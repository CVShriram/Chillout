export type HangoutActivity = {
  id: number;
  creator_id: number;
  title: string;
  description: string | null;
  activity_type: string;
  location_name: string | null;
  start_time: string | null;
  max_members: number;
  location_finalized: boolean;
  member_count: number;
  creator_name: string | null;
  is_planning: boolean;
};

export type HangoutMember = {
  id: number;
  name: string;
  is_creator: boolean;
  joined_at: string;
};

export type MembersResponse = {
  members: HangoutMember[];
  is_creator: boolean;
  member_count: number;
};

export type PollOption = {
  id: number;
  label: string;
  position: number;
  votes: number;
  voters: string[];
  voted_by_me: boolean;
};

export type Poll = {
  id: number;
  question: string;
  allow_multiple: boolean;
  created_by: number;
  total_votes: number;
  my_option_ids: number[];
  options: PollOption[];
};

export type ChatMessage = {
  id: number;
  user_id: number;
  user_name: string;
  kind: "text" | "poll";
  body: string | null;
  created_at: string;
  poll: Poll | null;
};

export type AlbumItem = {
  id: number;
  activity_id: number;
  user_id: number;
  user_name: string;
  media_type: "photo" | "video";
  url: string;
  caption: string | null;
  created_at: string;
  is_mine: boolean;
};

export type ChecklistItem = {
  id: number;
  text: string;
  done: boolean;
  created_by: number;
  created_by_name?: string;
  created_at: string;
};
