"""Send push notifications through the Expo Push Service.

Tokens are registered by the mobile app with ``POST /auth/push-token``. This
module keeps delivery best-effort: a push failure must never make a chat message
or poll request fail after it has already been written to the database.
"""

import json
import os
import urllib.error
import urllib.request
from typing import Iterable, Optional

from backend.app.database import get_db_connection


EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
BATCH_SIZE = 100


def send_push_to_users(
    user_ids: Iterable[int],
    title: str,
    body: str,
    data: Optional[dict] = None,
) -> int:
    """Send one notification to every registered device of the given users.

    Returns the number of messages handed to Expo. Invalid tokens reported by
    Expo are removed so they are not retried forever.
    """

    recipients = sorted({int(user_id) for user_id in user_ids})

    if not recipients:
        return 0

    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        placeholders = ",".join(["%s"] * len(recipients))
        cursor.execute(
            f"""
            SELECT id, token
            FROM user_push_tokens
            WHERE user_id IN ({placeholders})
            """,
            tuple(recipients),
        )
        rows = cursor.fetchall()
    finally:
        connection.close()

    tokens = [row[1] for row in rows]

    if not tokens:
        return 0

    access_token = os.getenv("EXPO_PUSH_ACCESS_TOKEN", "").strip()
    sent = 0

    for start in range(0, len(tokens), BATCH_SIZE):
        batch = tokens[start : start + BATCH_SIZE]
        messages = [
            {
                "to": token,
                "title": title,
                "body": body,
                "sound": "default",
                "channelId": "hangout-default",
                "data": data or {},
            }
            for token in batch
        ]

        request = urllib.request.Request(
            EXPO_PUSH_URL,
            data=json.dumps(messages).encode("utf-8"),
            headers={
                "Accept": "application/json",
                "Content-Type": "application/json",
                **(
                    {"Authorization": f"Bearer {access_token}"}
                    if access_token
                    else {}
                ),
            },
            method="POST",
        )

        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            print(f"Warning: Expo push delivery failed: {exc}")
            continue

        tickets = payload.get("data") or []

        if not isinstance(tickets, list):
            continue

        sent += len(batch)

        stale_ids = [
            row[0]
            for row, ticket in zip(rows[start : start + BATCH_SIZE], tickets)
            if isinstance(ticket, dict)
            and ((ticket.get("details") or {}).get("error") == "DeviceNotRegistered")
        ]

        if stale_ids:
            try:
                cleanup = get_db_connection()
                cleanup_cursor = cleanup.cursor()
                cleanup_cursor.execute(
                    "DELETE FROM user_push_tokens WHERE id = ANY(%s)",
                    (stale_ids,),
                )
                cleanup.commit()
                cleanup_cursor.close()
            except Exception as exc:
                print(f"Warning: could not remove stale push tokens: {exc}")
            finally:
                cleanup.close()

    return sent
