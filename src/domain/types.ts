/**
 * Description:  Shared types for the data the server sends to pages.
 * Author:       Alex
 * Dependencies: domain/draw.ts
 * @packageDocumentation
 */
import type { DrawMode, Validation } from './draw';
export type Member = {
  id: string;
  group_id: string;
  /** Null only for past-only people recorded without a Discord account. */
  discord_id: string | null;
  display_name: string;
  /** Path of the picture on Discord's image server, or null for someone without one. */
  avatar: string | null;
  role: 'admin' | 'member';
  active: boolean;
  /** Part of imported history only: no access, never in new draws, never messaged. */
  past_only: boolean;
};
/** Just enough of a person to show their picture and name. */
export type Face = Pick<Member, 'display_name' | 'avatar'>;
export type Exchange = {
  id: string;
  group_id: string;
  name: string;
  budget: number | null;
  currency: string;
  status: 'draft' | 'finalized' | 'completed';
  historical: boolean;
  history_complete: boolean;
  mode: DrawMode;
  recent_count: number;
  revision: number;
  /** Chronological order within the group; past years can be placed between others. */
  sequence: number;
  /** The day gifts are opened as YYYY-MM-DD, or null until an admin sets it. */
  opens_on: string | null;
  /** The time on that day as HH:MM:SS, or null for any time. */
  opens_at: string | null;
  place: string | null;
};
export type Group = {
  id: string;
  name: string;
  guild_id: string;
  admin: boolean;
  /** Null for the site's owner in a server they haven't been added to. */
  own_member_id: string | null;
  member_count: number;
  exchanges: Exchange[];
};
export type Context = {
  user: { id: string; discord_id: string } & Face;
  owner: boolean;
  /** True until the site has an owner. */
  setup_available: boolean;
  groups: Group[];
};
export type WishlistItem = {
  id: string;
  title: string;
  description: string;
  url: string | null;
  price: number | null;
  /** 1 is the most wanted. */
  position: number;
  created_at: string;
  updated_at: string;
};
export type GroupDetail = {
  group: Group;
  admin: boolean;
  members: Member[];
  exchanges: Exchange[];
};
export type Delivery = {
  id: string;
  giver: string;
  status: 'pending' | 'sending' | 'sent' | 'failed';
  attempts: number;
  error_code: string | null;
  sent_at: string | null;
  next_attempt_at?: string;
};
export type DeliveryProgress = {
  deliveries: Delivery[];
  total: number;
  pending: number;
  sending: number;
  sent: number;
  failed: number;
  next_attempt_at: string | null;
};
/** A giver's own progress, never shown to anyone else. */
export type GiftPlan = {
  /** The wish they're getting, or null for a gift that isn't on the list. */
  wish_id: string | null;
  picked: boolean;
  wrapped: boolean;
};
/** A question from a giver, who is the only one to see it here. */
export type AskedQuestion = { id: string; question: string; answer: string | null };
/** An open question for the signed-in person, with nothing that says who asked. */
export type SantaQuestion = { id: string; question: string; exchange_name: string };
/** Limits on questions, also enforced by the database. */
export const QUESTION_LIMITS = { waiting: 3, total: 10 };
export type ExchangeDetail = {
  exchange: Exchange;
  group_name: string;
  admin: boolean;
  own_member_id: string | null;
  recipient: ({ id: string; wishlist: WishlistItem[] } & Face) | null;
  /** Null until the person has picked or wrapped something. */
  plan: GiftPlan | null;
  questions: AskedQuestion[];
  participants: Pick<Member, 'id' | 'display_name' | 'avatar' | 'discord_id' | 'past_only'>[];
  validation: { report: Validation; optimal: boolean; created_at: string } | null;
  candidate_available: boolean;
  deliveries: Delivery[];
};
/** Whether each person in an exchange has added anything to their wishlist, never what they added. */
export type WishlistStatus = {
  people: ({ id: string; has_wishes: boolean } & Face)[];
  /** True when everyone with an empty wishlist was reminded in the last hour. */
  reminded_recently: boolean;
};
/** Cookie listing the exchanges whose gift tag is face up, so the server draws the right side. */
export const TAGS_COOKIE = 'ssbu-tags';
