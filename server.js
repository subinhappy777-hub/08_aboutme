import express from "express";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import {
  findUser, findUserById, listCredentials, saveCredential, findCredentialForUser,
  findCredentialOwner, updateCounter, deleteCredential, createChallenge,
  consumeChallenge, cleanExpiredRows, createSession, findSession, deleteSession,
} from "./db.js";

const app = express();
const port = Number(process.env.PORT || 3000);
const rpID = process.env.RP_ID || "localhost";
const rpName = process.env.RP_NAME || "나를 소개합니다";
const origin = process.env.ORIGIN || `http://localhost:${port}`;
const production = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
const sessionTtl = 8 * 60 * 60 * 1000;
const challengeTtl = 5 * 60 * 1000;
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");

if (production && !origin.startsWith("https://")) throw new Error("Production ORIGIN must use HTTPS.");
if (production) app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "publickey-credentials-get=(self), publickey-credentials-create=(self)");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' https://unpkg.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  next();
});
app.use((req, res, next) => {
  if (["POST", "DELETE"].includes(req.method) && req.get("origin") !== origin) return res.status(403).json({ error: "origin_rejected" });
  next();
});

const hash = value => crypto.createHash("sha256").update(value).digest("hex");
const fail = (res, status, error) => res.status(status).json({ error });
const randomId = () => crypto.randomBytes(24).toString("base64url");
function cookies(header) {
  const out = {};
  for (const part of (header || "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0) out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}
function setCookie(res, token, age) {
  res.setHeader("Set-Cookie", `aboutme_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${production ? "; Secure" : ""}`);
}
function clearCookie(res) {
  res.setHeader("Set-Cookie", `aboutme_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${production ? "; Secure" : ""}`);
}
async function auth(req, res, next) {
  try {
    const token = cookies(req.headers.cookie).aboutme_session;
    const tokenHash = token && hash(token);
    const session = tokenHash && await findSession(tokenHash);
    if (!session) { clearCookie(res); return fail(res, 401, "authentication_required"); }
    const user = await findUserById(session.user_id);
    if (!user) { clearCookie(res); return fail(res, 401, "authentication_required"); }
    req.user = user;
    req.tokenHash = tokenHash;
    next();
  } catch (error) { console.error("auth_lookup_failed", error.message); fail(res, 503, "authentication_unavailable"); }
}
async function addChallenge(user, purpose, value) {
  const id = randomId();
  await createChallenge(id, user.id, purpose, value, Date.now() + challengeTtl);
  return id;
}
const credentialForVerify = row => ({
  id: row.credential_id,
  publicKey: Buffer.from(row.public_key, "base64url"),
  counter: row.counter,
  transports: row.transports,
});
const privateSamples = {
  "demo-subin": [
    { id: "a1", title: "가상 프로젝트 메모", summary: "과제 시연용 가상 자료입니다." },
    { id: "a2", title: "가상 학습 기록", summary: "실제 개인정보가 아닌 테스트 기록입니다." },
    { id: "a3", title: "가상 회고 문서", summary: "보호 영역 확인용 예시 문서입니다." },
  ],
  "demo-guest": [
    { id: "b1", title: "계정 B 샘플 자료", summary: "A와 구분되는 가상 자료입니다." },
    { id: "b2", title: "계정 B 학습 기록", summary: "실제 개인정보가 아닌 테스트 기록입니다." },
    { id: "b3", title: "계정 B 회고 문서", summary: "접근 통제 확인용 예시입니다." },
  ],
};

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/me", auth, (req, res) => res.json({ user: { username: req.user.username, displayName: req.user.display_name } }));

app.post("/api/passkeys/register/options", async (req, res) => {
  try {
    const username = req.body?.username;
    if (typeof username !== "string" || !/^([a-z0-9-]){3,40}$/.test(username)) return fail(res, 400, "invalid_account");
    const user = await findUser(username);
    if (!user) return fail(res, 404, "account_not_found");
    const token = cookies(req.headers.cookie).aboutme_session;
    const session = token && await findSession(hash(token));
    const credentials = await listCredentials(user.id);
    if (credentials.length && (!session || session.user_id !== user.id)) return fail(res, 401, "authentication_required");
    if (session && session.user_id !== user.id) return fail(res, 403, "account_mismatch");
    const options = await generateRegistrationOptions({
      rpName, rpID, userID: Buffer.from(user.id), userName: user.username, userDisplayName: user.display_name,
      attestationType: "none", timeout: challengeTtl,
      excludeCredentials: credentials.map(c => ({ id: c.credential_id, transports: c.transports })),
      // Leave the authenticator type open so users can use Windows Hello or a phone passkey.
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    res.json({ challengeId: await addChallenge(user, "registration", options.challenge), options });
  } catch (error) { console.error("registration_options_failed", error.message); fail(res, 500, "registration_options_failed"); }
});

app.post("/api/passkeys/register/verify", async (req, res) => {
  try {
    const body = req.body || {};
    const user = await findUser(body.username);
    if (!user || !body.challengeId || !body.response) return fail(res, 400, "invalid_registration_request");
    const token = cookies(req.headers.cookie).aboutme_session;
    const session = token && await findSession(hash(token));
    if (session && session.user_id !== user.id) return fail(res, 403, "account_mismatch");
    if ((await listCredentials(user.id)).length && !session) return fail(res, 401, "authentication_required");
    const challenge = await consumeChallenge(body.challengeId, user.id, "registration");
    if (!challenge) return fail(res, 400, "challenge_invalid_or_reused");
    const result = await verifyRegistrationResponse({ response: body.response, expectedChallenge: challenge.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
    if (!result.verified || !result.registrationInfo) return fail(res, 401, "registration_rejected");
    const credential = result.registrationInfo.credential;
    await saveCredential({
      id: credential.id, userId: user.id, publicKey: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter, transports: body.response.response.transports || credential.transports || [],
      name: typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 40) : `패스키 ${new Date().toLocaleDateString("ko-KR")}`,
    });
    res.status(201).json({ verified: true, message: "패스키를 등록했습니다." });
  } catch (error) { console.error("registration_verify_failed", error.message); fail(res, 401, "registration_rejected"); }
});

app.post("/api/passkeys/login/options", async (req, res) => {
  try {
    const username = req.body?.username;
    const user = typeof username === "string" ? await findUser(username) : null;
    const credentials = user ? await listCredentials(user.id) : [];
    if (!user || !credentials.length) return fail(res, 401, "authentication_failed");
    const options = await generateAuthenticationOptions({ rpID, allowCredentials: credentials.map(c => ({ id: c.credential_id, transports: c.transports })), userVerification: "required", timeout: challengeTtl });
    res.json({ challengeId: await addChallenge(user, "authentication", options.challenge), options });
  } catch (error) { console.error("authentication_options_failed", error.message); fail(res, 500, "authentication_options_failed"); }
});

app.post("/api/passkeys/login/verify", async (req, res) => {
  try {
    const body = req.body || {};
    if (!body.challengeId || !body.response || typeof body.response.id !== "string") return fail(res, 401, "authentication_failed");
    const owner = await findCredentialOwner(body.response.id);
    if (!owner) return fail(res, 401, "authentication_failed");
    const challenge = await consumeChallenge(body.challengeId, owner.user_id, "authentication");
    if (!challenge) return fail(res, 401, "challenge_invalid_or_reused");
    const stored = await findCredentialForUser(body.response.id, owner.user_id);
    if (!stored) return fail(res, 401, "authentication_failed");
    const result = await verifyAuthenticationResponse({ response: body.response, expectedChallenge: challenge.challenge, expectedOrigin: origin, expectedRPID: rpID, credential: credentialForVerify(stored), requireUserVerification: true });
    if (!result.verified) return fail(res, 401, "authentication_failed");
    await updateCounter(stored.credential_id, stored.user_id, result.authenticationInfo.newCounter);
    const token = crypto.randomBytes(32).toString("base64url");
    await createSession(hash(token), stored.user_id, Date.now() + sessionTtl);
    setCookie(res, token, sessionTtl / 1000);
    const user = await findUserById(stored.user_id);
    res.json({ verified: true, message: "패스키 로그인이 완료됐습니다.", user: { username: user.username, displayName: user.display_name } });
  } catch (error) { console.error("authentication_verify_failed", error.message); fail(res, 401, "authentication_failed"); }
});

app.get("/api/private", auth, (req, res) => {
  if (req.query.account && req.query.account !== req.user.username) return fail(res, 403, "account_mismatch");
  const items = privateSamples[req.user.username];
  if (!items) return fail(res, 403, "account_has_no_private_data");
  res.json({ account: req.user.username, items });
});

app.get("/api/passkeys", auth, async (req, res) => {
  try { res.json({ passkeys: (await listCredentials(req.user.id)).map(c => ({ id: c.credential_id, name: c.name, createdAt: c.created_at })) }); }
  catch (error) { console.error("passkey_list_failed", error.message); fail(res, 503, "passkey_list_unavailable"); }
});
app.delete("/api/passkeys/:credentialId", auth, async (req, res) => {
  try {
    const own = await findCredentialForUser(req.params.credentialId, req.user.id);
    if (!own) return fail(res, 404, "passkey_not_found");
    if ((await listCredentials(req.user.id)).length < 2) return fail(res, 409, "last_passkey_cannot_be_deleted");
    await deleteCredential(own.credential_id, req.user.id);
    res.json({ deleted: true });
  } catch (error) { console.error("passkey_delete_failed", error.message); fail(res, 503, "passkey_delete_unavailable"); }
});
app.post("/api/logout", auth, async (req, res) => {
  try { await deleteSession(req.tokenHash); clearCookie(res); res.json({ loggedOut: true }); }
  catch (error) { console.error("logout_failed", error.message); fail(res, 503, "logout_unavailable"); }
});

// Serve the public introduction page at the site's root URL in production.
app.get("/", (_req, res) => res.redirect(302, "/index.html"));

// Vercel serves /public files itself. Keep Express static serving for local development.
if (!process.env.VERCEL) app.use(express.static(publicDir, { index: "index.html", dotfiles: "deny", etag: false, lastModified: false }));
app.use((req, res) => req.path.startsWith("/api/") ? fail(res, 404, "not_found") : res.status(404).send("페이지를 찾을 수 없습니다."));

export default app;

if (!process.env.VERCEL) {
  cleanExpiredRows().catch(error => console.error("cleanup_failed", error.message));
  setInterval(() => cleanExpiredRows().catch(error => console.error("cleanup_failed", error.message)), 60000).unref();
  app.listen(port, "0.0.0.0", () => console.log(`About-me server listening on ${port} at ${origin}`));
}

