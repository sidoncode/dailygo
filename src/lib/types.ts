export type ChecklistItem = { id: string; text: string; done: boolean };

export type Note = {
  id: string;
  user_id: string;
  title: string;
  body: string;
  color: string;
  pinned: boolean;
  note_date: string; // YYYY-MM-DD in the user's time zone
  tags: string[];
  checklist: ChecklistItem[];
  created_at: string;
  updated_at: string;
};

export type ItemKind = "event" | "task" | "plan";

export type CalendarItem = {
  id: string;
  user_id: string;
  note_id: string | null;
  kind: ItemKind;
  title: string;
  description: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  rrule: string | null;
  is_private: boolean;
  done: boolean;
  deleted_at: string | null;
  updated_at: string;
};

export type Repeat = "none" | "daily" | "weekly" | "monthly";

export type Reminder = {
  id: string;
  user_id: string;
  item_id: string;
  remind_at: string;
  repeat: Repeat;
  next_fire_at: string | null;
  notified_at: string | null;
  done_at: string | null;
};

export type AppNotification = {
  id: string;
  reminder_id: string | null;
  item_id: string | null;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

export type Attachment = {
  id: string;
  note_id: string;
  kind: "audio" | "photo";
  storage_path: string;
  mime: string;
  created_at: string;
};

export type Share = {
  id: string;
  scope: "item" | "day";
  item_id: string | null;
  day: string | null;
  tz: string;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
};
