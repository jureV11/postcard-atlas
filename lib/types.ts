export type Group = {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
  created_at: string;
  owner_member_id: string | null;
};

export type Member = {
  id: string;
  group_id: string;
  /** Null for a former member — their account was detached when they left. */
  user_id: string | null;
  /** When they left the group; null while they're a member. */
  left_at: string | null;
  display_name: string;
  avatar_path: string | null;
  color: string;
  home_city: string;
  home_country: string;
  home_country_code: string;
  home_lat: number;
  home_lng: number;
  created_at: string;
};

export type MemberWithAvatar = Member & { avatar_url: string | null };

export type PostcardStatus = "in_transit" | "received" | "lost";

/**
 * A row of the `postcard_feed` view. While a card is in transit, who sent it
 * and where from are null for everyone but the sender.
 */
export type Postcard = {
  id: string;
  group_id: string;
  sender_id: string | null;
  recipient_id: string;
  from_city: string | null;
  from_country: string | null;
  from_country_code: string | null;
  from_lat: number | null;
  from_lng: number | null;
  sent_on: string; // YYYY-MM-DD
  received_on: string | null;
  status: PostcardStatus;
  created_at: string;
  revealed: boolean;
  front_path: string | null;
  back_path: string | null;
  message: string | null;
  note: string | null;
  has_front: boolean;
  has_back: boolean;
  has_message: boolean;
  /**
   * Arrived, and so has every other card from the same sender and city
   * posted within 10 days. Only public cards count in stats and are seen by everyone.
   */
  is_public: boolean;
  /** The recipient's address this card was sent to (null only before migration 0012). */
  recipient_address_id?: string | null;
  to_address_line?: string | null;
  to_city?: string | null;
  to_country?: string | null;
  to_country_code?: string | null;
  to_lat?: number | null;
  to_lng?: number | null;
  /** When the sender gave up on it (status "lost", migration 0015). */
  lost_on?: string | null;
  /** Handed over in person instead of posted (migration 0019): no time in the post. */
  hand_delivered?: boolean;
  /** Posted from another country than the one it's from (migration 0035): can't be the fastest or slowest. */
  posted_elsewhere?: boolean;
};

/** One of a member's addresses (up to 5 active; exactly one is current). */
export type Address = {
  id: string;
  member_id: string;
  group_id: string;
  address_line: string;
  city: string;
  country: string;
  country_code: string;
  lat: number;
  lng: number;
  is_current: boolean;
  created_at: string;
  /** Retired: hidden from lists and pickers, kept for the history of cards sent there (migration 0013). */
  retired_at?: string | null;
};

/** Where a card ended up: the address it was sent to, falling back to the recipient's home. */
export function destinationOf(
  card: Pick<Postcard, "to_lat" | "to_lng" | "to_city">,
  recipient: Pick<Member, "home_lat" | "home_lng" | "home_city"> | undefined,
): { lat: number; lng: number; city: string } | null {
  if (card.to_lat != null && card.to_lng != null) return { lat: card.to_lat, lng: card.to_lng, city: card.to_city ?? "" };
  return recipient ? { lat: recipient.home_lat, lng: recipient.home_lng, city: recipient.home_city } : null;
}

/** A card whose origin is known to the viewer (received, or sent by them). */
export type LocatedPostcard = Postcard & {
  sender_id: string;
  from_city: string;
  from_country: string;
  from_country_code: string;
  from_lat: number;
  from_lng: number;
};

export function isLocated<T extends Postcard>(c: T): c is T & LocatedPostcard {
  return c.sender_id !== null && c.from_lat !== null && c.from_lng !== null && c.from_country_code !== null;
}

/** A time the group met up (migration 0020), with who was there and its photos. */
export type Meetup = {
  id: string;
  group_id: string;
  title: string;
  starts_on: string; // YYYY-MM-DD
  ends_on: string | null;
  city: string | null;
  country: string | null;
  country_code: string | null;
  lat: number | null;
  lng: number | null;
  postcard_id: string | null;
  created_by: string | null;
  created_at: string;
  stops?: MeetupStop[]; // the places after the first, on a trip through several (migration 0023)
  flag_codes?: string[]; // the countries whose flags it shows, picked by hand; empty = the first place's (migration 0026)
};

/** A place on a meetup: its own city is the first one, `stops` the rest. */
export type MeetupStop = { name: string; country: string; countryCode: string; lat: number; lng: number };

export type MeetupPhoto = {
  id: string;
  meetup_id: string;
  path: string;
  is_main: boolean;
  uploaded_by: string | null;
  created_at: string;
  // Migration 0021: may be missing before it has run
  caption?: string | null;
  position?: number | null;
  focus_x?: number | null; // which part of the photo shows when it's cropped, in % (empty = the middle)
  focus_y?: number | null;
  // Migration 0028: videos sit in the same gallery (may be missing before it has run)
  kind?: "photo" | "video";
  poster_path?: string | null; // a video's still image
  video_status?: "processing" | "ready" | "failed" | null;
};

/** A card sent to, or received from, someone outside the group: only its owner ever sees it (migration 0020). */
export type PrivatePostcard = {
  id: string;
  user_id: string;
  direction: "sent" | "received";
  person: string; // who it went to, or came from
  /** Where it was posted from */
  from_city: string | null;
  from_country: string | null;
  from_country_code: string | null;
  from_lat: number | null;
  from_lng: number | null;
  sent_on: string;
  received_on: string | null;
  message: string; // what the card says
  note: string;
  front_path: string | null;
  back_path: string | null;
  created_at: string;
};

/** Someone's write-up of a meetup (one each). */
export type MeetupNote = {
  id: string;
  meetup_id: string;
  member_id: string;
  body: string;
  created_at: string;
  updated_at: string;
};
