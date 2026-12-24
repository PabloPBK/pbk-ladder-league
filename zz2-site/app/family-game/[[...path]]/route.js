import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { act, initialGame, resolveTimedState, tvView } from "../../../lib/family-game/game";
import { makeAnswerSheets, makeSongAnswerSheet } from "../../../lib/family-game/answer-sheets";
import { renderLogin, renderScreen } from "../../../lib/family-game/screen";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = {
    "Cache-Control": "private, no-store, max-age=0",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "X-Content-Type-Options": "nosniff",
    // Preserve the Origin on same-origin HTML form submissions; still suppress cross-site referrers.
    "Referrer-Policy": "same-origin",
    "X-Frame-Options": "DENY",
};
const cookieName = (role) => "zz2_family_" + role;
const password = (role) => role === "host" ? process.env.FAMILY_GAME_HOST_PASSWORD : process.env.FAMILY_GAME_TV_PASSWORD;
function equal(a, b) { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); }
function sign(role, until) { return createHmac("sha256", password(role)).update("zz2-family-v1:" + role + ":" + until).digest("hex"); }
function authorized(request, role) {
    if (!password(role))
        return false;
    const cookie = request.headers.get("cookie")?.split(";").map(x => x.trim()).find(x => x.startsWith(cookieName(role) + "="))?.split("=")[1];
    if (!cookie)
        return false;
    const [expiry, sig] = cookie.split(".");
    const until = Number(expiry);
    return Number.isSafeInteger(until) && until > Date.now() && until < Date.now() + 24 * 3600_000 + 10_000 && typeof sig === "string" && equal(sig, sign(role, until));
}
function enabled() { return Boolean(password("host") && password("tv")); }
const route = (r) => new URL(r.url).pathname.replace(/\/$/, "").replace(/^\/family-game(?:\/|$)/, "") || "family-game";
function sameOrigin(req) {
    const origin = req.headers.get("origin");
    if (!origin)
        return false;
    try {
        return new URL(origin).host === new URL(req.url).host;
    }
    catch {
        return false;
    }
}
const page = (html, status = 200, nonce = "") => new Response(html, { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src " + (nonce ? "'nonce-" + nonce + "'" : "'none'") + "; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" } });
const json = (body, status = 200) => Response.json(body, { status, headers });
const redirect = (location, cookies) => {
    const h = new Headers({ ...headers, Location: location });
    for (const c of cookies ?? [])
        h.append("Set-Cookie", c);
    return new Response(null, { status: 303, headers: h });
};
function key() { return "family-game/" + (process.env.VERCEL_ENV === "production" ? "production" : "preview") + "/game-v1.json"; }
async function read() {
    const result = await get(key(), { access: "private", useCache: false });
    if (!result)
        return { game: initialGame(), exists: false };
    if (result.statusCode !== 200)
        throw Error("Read unsuccessful");
    return { game: await new Response(result.stream).json(), exists: true };
}
// The game is controlled by one host. The server checks the saved revision
// immediately before applying each action; the host serializes its requests.
// Blob conditional ETags are not interoperable on this project's storage.
async function write(game, exists) {
    await put(key(), JSON.stringify(game), { access: "private", addRandomSuffix: false, allowOverwrite: exists, contentType: "application/json", ttlDays: 30 });
}
export async function GET(request) {
    if (!enabled())
        return new Response("Not found", { status: 404, headers });
    const path = route(request);
    if (path === "family-game")
        return redirect("/family-game/host");
    if (path === "logout")
        return redirect("/family-game/host", ["host", "tv"].map(r => cookieName(r) + "=; Path=/family-game; HttpOnly; Secure; SameSite=Strict; Max-Age=0"));
    if (path === "song-answer-sheet.pdf") {
        if (!authorized(request, "host"))
            return redirect("/family-game/host");
        try {
            return new Response(await makeSongAnswerSheet(), { headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="Guess the Song Answer Sheet.pdf"' } });
        } catch {
            return json({ error: "Could not create the song answer sheet." }, 422);
        }
    }
    if (path === "answer-sheets.pdf") {
        if (!authorized(request, "host"))
            return redirect("/family-game/host");
        const round = new URL(request.url).searchParams.get("round") ?? "all";
        if (!["all", "1", "2"].includes(round))
            return json({ error: "Choose round 1, round 2, or both." }, 400);
        let game;
        try { ({ game } = await read()); }
        catch { return json({ error: "Game storage is unavailable. Please retry." }, 503); }
        try {
            const bytes = await makeAnswerSheets(game, round);
            const filename = round === "all" ? "Family_Game_Night_Answer_Sheets.pdf" : "Family_Game_Night_Round_" + round + ".pdf";
            return new Response(bytes, { headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="' + filename + '"' } });
        } catch (error) {
            return json({ error: error instanceof Error ? error.message : "Could not create the answer sheets." }, 422);
        }
    }
    if (path === "state") {
        const host = new URL(request.url).searchParams.get("view") === "host";
        if (host ? !authorized(request, "host") : !(authorized(request, "tv") || authorized(request, "host")))
            return json({ error: "Authentication required." }, 401);
        try {
            const { game } = await read();
            const effective = resolveTimedState(game);
            return json(host ? effective : tvView(effective));
        }
        catch {
            return json({ error: "Game storage is unavailable. Please retry." }, 503);
        }
    }
    if (path !== "host" && path !== "tv")
        return new Response("Not found", { status: 404, headers });
    if (!authorized(request, path) && !(path === "tv" && authorized(request, "host")))
        return page(renderLogin(path));
    const nonce = randomBytes(18).toString("base64");
    return page(renderScreen(path, nonce), 200, nonce);
}
export async function POST(request) {
    if (!enabled())
        return new Response("Not found", { status: 404, headers });
    if (!sameOrigin(request))
        return json({ error: "Invalid origin." }, 403);
    const path = route(request);
    if (path === "host" || path === "tv") {
        const form = await request.formData();
        const supplied = form.get("password");
        if (typeof supplied !== "string" || supplied.length > 256 || !equal(supplied, password(path)))
            return page(renderLogin(path, true), 401);
        const until = Date.now() + 12 * 3600_000;
        return redirect("/family-game/" + path, [cookieName(path) + "=" + until + "." + sign(path, until) + "; Path=/family-game; HttpOnly; Secure; SameSite=Strict; Max-Age=43200"]);
    }
    if (path !== "state")
        return json({ error: "Not found" }, 404);
    if (!authorized(request, "host"))
        return json({ error: "Host access required." }, 401);
    let a;
    try {
        const text = await request.text();
        if (text.length > 150000)
            throw Error();
        a = JSON.parse(text);
        if (!a || typeof a !== "object")
            throw Error();
    }
    catch {
        return json({ error: "Invalid request." }, 400);
    }
    let current;
    try {
        current = await read();
        current.game = resolveTimedState(current.game);
    }
    catch (error) {
        if (error instanceof BlobPreconditionFailedError) return json({ error: "Game state changed. Reload the host page before trying again." }, 409);
        console.warn("Family game read failed:", error instanceof Error ? error.constructor.name : "UnknownError");
        return json({ error: "Game storage is unavailable. Please retry." }, 503);
    }
    if (a.revision !== current.game.revision)
        return json({ error: "Game state changed. Reload the host page before trying again." }, 409);
    let next;
    try {
        next = act(current.game, a);
    }
    catch (e) {
        return json({ error: e instanceof Error ? e.message : "Invalid action." }, 400);
    }
    try {
        await write(next, current.exists);
        return json(next);
    }
    catch (e) {
        console.warn("Family game save failed:", e instanceof Error ? e.constructor.name : "UnknownError");
        return json({ error: e instanceof BlobPreconditionFailedError ? "Game state changed. Reload the host page." : "Could not save the game. Please retry." }, e instanceof BlobPreconditionFailedError ? 409 : 503);
    }
}
