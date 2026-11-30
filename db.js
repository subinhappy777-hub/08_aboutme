import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  throw new Error("Set SUPABASE_URL and SUPABASE_SECRET_KEY in the server environment.");
}

// This client is imported by the server only. Never expose this key to public/app.js.
export const db = createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

async function one(query) {
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

async function many(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export const findUser = username => one(db.from("users").select("id,username,display_name").eq("username", username));
export const findUserById = id => one(db.from("users").select("id,username,display_name").eq("id", id));
export const listCredentials = userId => many(db.from("credentials").select("credential_id,public_key,counter,transports,name,created_at").eq("user_id", userId).order("created_at"));
export const findCredentialForUser = (id, userId) => one(db.from("credentials").select("credential_id,user_id,public_key,counter,transports,name,created_at").eq("credential_id", id).eq("user_id", userId));
export const findCredentialOwner = id => one(db.from("credentials").select("user_id").eq("credential_id", id));

export async function saveCredential(credential) {
  const { error } = await db.from("credentials").insert({
    credential_id: credential.id,
    user_id: credential.userId,
    public_key: credential.publicKey,
    counter: credential.counter,
    transports: credential.transports || [],
    name: credential.name,
  });
  if (error) throw error;
}

export async function updateCounter(id, userId, counter) {
  const { error } = await db.from("credentials").update({ counter }).eq("credential_id", id).eq("user_id", userId);
  if (error) throw error;
}

export async function deleteCredential(id, userId) {
  const { error } = await db.from("credentials").delete().eq("credential_id", id).eq("user_id", userId);
  if (error) throw error;
}

export async function createChallenge(id, userId, purpose, challenge, expiresAt) {
  const { error } = await db.from("challenges").insert({ id, user_id: userId, purpose, challenge, expires_at: new Date(expiresAt).toISOString() });
  if (error) throw error;
}

// Conditional UPDATE consumes a challenge once; concurrent replays cannot both succeed.
export async function consumeChallenge(id, userId, purpose) {
  const now = new Date().toISOString();
  return one(db.from("challenges").update({ consumed_at: now }).eq("id", id).eq("user_id", userId).eq("purpose", purpose).is("consumed_at", null).gt("expires_at", now).select("id,challenge"));
}

export async function cleanExpiredRows() {
  const now = new Date().toISOString();
  const [challenges, sessions] = await Promise.all([
    db.from("challenges").delete().or(`expires_at.lte.${now},consumed_at.not.is.null`),
    db.from("sessions").delete().lte("expires_at", now),
  ]);
  if (challenges.error) throw challenges.error;
  if (sessions.error) throw sessions.error;
}

export async function createSession(tokenHash, userId, expiresAt) {
  const { error } = await db.from("sessions").insert({ token_hash: tokenHash, user_id: userId, expires_at: new Date(expiresAt).toISOString() });
  if (error) throw error;
}

export const findSession = tokenHash => one(db.from("sessions").select("token_hash,user_id,expires_at").eq("token_hash", tokenHash).gt("expires_at", new Date().toISOString()));

export async function deleteSession(tokenHash) {
  const { error } = await db.from("sessions").delete().eq("token_hash", tokenHash);
  if (error) throw error;
}
