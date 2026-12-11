export type GameStatus = "lobby" | "question" | "reveal" | "podium";

export type Option = { handle: string; name: string; role: string };

export type RevealedPost = Option & { posted_at: string | null };

export type GameState = {
  id: number;
  status: GameStatus;
  round_number: number;
  max_rounds: number;
  post_text: string | null;
  options: Option[];
  revealed_post: RevealedPost | null;
  round_started_at: string | null;
  duration_sec: number;
  updated_at: string;
};

export type Player = { id: string; username: string; score: number; streak: number };

export type Guess = {
  id: string;
  round_number: number;
  player_id: string;
  chosen_handle: string;
  is_correct: boolean;
  points_earned: number;
};

export type PresenceMeta = {
  playerId: string;
  username: string;
  role: "host" | "player";
};

export type RpcResult = { ok: boolean; reason?: string; [key: string]: unknown };

export type SoloQuestion = { postId: string; text: string; options: Option[] };

export type SoloAnswer = { correct: boolean; revealed: RevealedPost };

export const GAME_COLUMNS =
  "id,status,round_number,max_rounds,post_text,options,revealed_post,round_started_at,duration_sec,updated_at";

export const PLAYER_COLUMNS = "id,username,score,streak";

export const GUESS_COLUMNS = "id,round_number,player_id,chosen_handle,is_correct,points_earned";

/** Live lock-in count for the open round. Only the host subscribes to it. */
export type RoundProgress = { round_number: number; locked_in_count: number };

export const PROGRESS_COLUMNS = "round_number,locked_in_count";
