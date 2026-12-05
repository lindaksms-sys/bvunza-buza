# Voice notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A WhatsApp voice note in Shona, Ndebele or English is transcribed, answered by the AI with text and tap buttons and, unless switched off, with a spoken reply.

**Architecture:** n8n downloads the voice note with its WhatsApp token and posts the bytes (base64) to the chat edge function. The function transcribes with CAIMEX, runs the existing model loop, then synthesises the reply with CAIMEX speech, stores it in the public `voice-replies` bucket and returns its URL. n8n sends the audio by link before the text and buttons.

**Tech Stack:** Supabase Edge Functions (Deno), CAIMEX `/v1/audio/transcriptions` and `/v1/audio/speech`, Supabase Storage, n8n (live workflow `Nqoms8nVSCYtvJ1u`), WhatsApp Cloud API.

**Spec:** `docs/superpowers/specs/2026-12-05-voice-notes-design.md`

## Global Constraints

- British English, no em dashes, no comma before "and", contractions, in code comments and copy.
- Secrets don't move: WhatsApp token only in n8n, CAIMEX key only in the edge function.
- A voice note routes to Bvunza Buza only when the phone sent GOGO or TINO in the last 24 hours.
- Decoded audio over 5 MB is refused with 413.
- n8n timeout on the chat call: 120 000 ms.

## Review Focus

- A voice note with nothing audible (silence, a cough): the customer gets the "couldn't hear" line, no model call, audit row with `error = "empty transcript"`. Test in Task 2.
- Speech synthesis fails or returns a format WhatsApp can't play: the text reply still goes out, `voice_reply_url` is null, audit `error` notes it but `ok` stays true. Test in Task 2.
- A voice note while staff hold the chat (`handoff` or `human`): transcript is stored for staff, no AI reply, no speech. Test in Task 2.
- A text message with `audio` absent after the change: identical behaviour to today. Test in Task 2.
- A voice note from a phone not remembered for Bvunza Buza: goes to the demo's unsupported path exactly as before. Checked in Task 3 by reading the Read message code path, no live test.

---

### Task 1: Storage bucket

**Files:**
- Create: `supabase/migrations/20261205120000_voice_replies_bucket.sql`

- [x] Apply the migration to project `atnxrmfcmpslqsebyjgh` (MCP `apply_migration`, name `voice_replies_bucket`).
- [x] Verify: `select id, public from storage.buckets where id = 'voice-replies'` returns one row with `public = true`.
- [x] Commit.

### Task 2: Chat function, audio in and voice out

**Files:**
- Modify: `supabase/functions/chat/index.ts`

**Interfaces:**
- Request adds `audio?: { base64: string; mime_type?: string }` and `voice_reply?: boolean` (default true when `audio` is given).
- Response adds `transcript: string | null`, `voice_reply_url: string | null` and `voice_reply_mime: string | null`.
- New functions: `transcribe(bytes: Uint8Array, mime: string, hint: string): Promise<{ text: string; model: string }>`, `speak(text: string, lang: "sn" | "nd" | "en"): Promise<{ bytes: Uint8Array; mime: string; ext: string; model: string } | null>`, `guessLang(text: string): "sn" | "nd" | "en"`.
- Constants: `STT = "languages-lab-stt-large-1.3"`, `STT_FALLBACK = "whisper-1"`, `TTS = "languages-lab-tts-large-1.3"`, `TTS_FALLBACK = "gpt-4o-mini-tts"`, `MAX_AUDIO_BYTES = 5 * 1024 * 1024`.

- [x] Parse `audio`; when `text` is empty and `audio.base64` decodes to 1 byte or more, transcribe (STT, then STT_FALLBACK on any error) with `prompt` = the business's menu names joined by ", ". Push `transcribe_audio` to `called`.
- [x] Empty transcript: store customer message `🎤 (voice note, nothing heard)`, reply with the fixed three-language line, insert the ai message and audit (`ok: false`, `error: "empty transcript"`), return 200 with `transcript: ""`.
- [x] Store the customer message as `🎤 ` + transcript. Add to the system prompt, after LANGUAGE: "Messages starting with 🎤 were voice notes transcribed automatically and may contain small spelling mistakes; read them generously."
- [x] After the reply is final, when `ctx.handoff` is false, the turn came from audio and `voice_reply !== false`: `speak(reply, guessLang(reply))`, trying `response_format` "opus" then "mp3" on TTS, then TTS_FALLBACK with "opus" then "mp3". Upload to `voice-replies/{conv.id}/{Date.now()}.{ext}` with the mime type, `getPublicUrl`, return it. Push `speak_reply` to `called`. On any failure set `voice_reply_url: null` and append `speech: <error>` to the audit `error` without flipping `ok`.
- [x] Audit `model` becomes `"<chat model> + stt:<stt model> + tts:<tts model>"` when those ran.
- [x] Deploy (MCP `deploy_edge_function`, `verify_jwt: false`, as today).
- [x] (CAIMEX speech returns 403 on the free tier; verified on 5 December 2026 through the OpenRouter fallback in Task 3b. Retest the CAIMEX path once the workspace has credits.) Verify with the scratchpad sample (`sample-en.ogg`, base64) as `channel: "web"`, `business: "kwa-gogo"`, `customer_ref: "voice-test-<time>"`: the response has a transcript mentioning sadza, a reply and a `voice_reply_url` that downloads with `ffprobe` showing an audio stream.
- [x] Verify a text-only request is unchanged: same body with `text: "Hello"` and no audio returns a reply and `voice_reply_url: null`.
- [x] Verify `voice_reply: false` with audio returns `voice_reply_url: null` and a reply.
- [x] Commit.

### Task 3: n8n live workflow and repo backup

**Files:**
- Modify (live): workflow `Nqoms8nVSCYtvJ1u` nodes `Read message`, `Bvunza chat`, `Bvunza payloads`; new nodes `Voice note?`, `Get media URL`, `Download audio`, `Audio to base64`.
- Replace: `n8n/backup-WA-Demo-Agent-2026-12-04.json` with `n8n/backup-WA-Demo-Agent-2026-12-05.json` (fresh export, verify token placeholder restored).

- [x] `Read message`: add `audio: msg.type === 'audio' && msg.audio ? { id: msg.audio.id, mime_type: msg.audio.mime_type, voice: !!msg.audio.voice } : null` to the returned json. Nothing else changes.
- [x] Rewire the `To Bvunza?` true output to `Voice note?` (IF on `$('Read message').first().json.audio`). True: `Get media URL` (GET `https://graph.facebook.com/v23.0/{{ audio.id }}`, header auth credential `E8v4RWVQO0g8XeGF`) then `Download audio` (GET `{{ $json.url }}`, same credential, response format file) then `Audio to base64` (Code: `VOICE_REPLY = true`; reads the binary with `this.helpers.getBinaryDataBuffer(0, 'data')`, returns `{ audio: { base64, mime_type }, voice_reply: VOICE_REPLY }`) then `Bvunza chat`. False: `Bvunza chat`.
- [x] `Bvunza chat` body: add `audio: $json.audio ?? undefined, voice_reply: $json.voice_reply ?? undefined`; timeout 120000.
- [x] `Bvunza payloads`: when `src.voice_reply_url` is set, push `{ ...base, type: 'audio', audio: { link: src.voice_reply_url } }` first.
- [x] Validate the workflow (MCP `n8n_validate_workflow`) and confirm it's still active.
- [x] Export the full workflow to the new backup file, replace the verify token literal with `REPLACE_WITH_YOUR_META_VERIFY_TOKEN`, delete the old backup.
- [x] Commit.

### Task 3b: OpenRouter fallback for speech (added 5 December 2026)

**Files:**
- Create: `supabase/migrations/20261205180000_openrouter_key.sql`
- Modify: `supabase/functions/chat/index.ts`

CAIMEX speech returns 403 on the free tier, so OpenRouter's audio endpoints become the last attempt in both directions. CAIMEX stays first because its models are hosted in Zimbabwe.

- [x] `public.openrouter_key()` reads `OPENROUTER_API_KEY` from `private.secrets`, security definer, execute granted to `service_role` only. Applied to the project.
- [x] `transcribe()`: after the CAIMEX attempts, `openai/whisper-large-v3` through `https://openrouter.ai/api/v1/audio/transcriptions` (same multipart form), with the menu prompt then without. Skipped when the key is absent.
- [x] `speak()`: after the CAIMEX attempts, `elevenlabs/eleven-v4-turbo` voice `sarah` as `mp3` through `https://openrouter.ai/api/v1/audio/speech`, with `provider.options.elevenlabs.language_code` then without. Skipped for Ndebele (no OpenRouter voice lists it) and when the key is absent.
- [x] Audit `model` shows `stt:openrouter:...` or `tts:openrouter:...` when the fallback answered.
- [x] Deploy (v9) and verify a text-only request and the voice sample without a key: both unchanged.
- [x] Insert the key from the Supabase SQL editor: `insert into private.secrets (name, value) values ('OPENROUTER_API_KEY', '<key>');` then rerun the voice sample and expect a transcript and an `mp3` `voice_reply_url`. (Done 5 December 2026: transcript "two Setsa and Niyama for pickup", reply read it as sadza and beef stew, audit `stt:openrouter:openai/whisper-large-v3 + tts:openrouter:elevenlabs/eleven-v4-turbo`, mp3 44.1 kHz mono 6.2 s.)
- [x] Commit.

### Task 4: Delivery check

- [x] The user sends GOGO, then a Shona voice note, from a real phone. Expected: a voice reply, then text and buttons; the Inbox shows `🎤 <transcript>`. (Done 5 December 2026: voice reply arrived, then the text and buttons. The whole turn took 21 s, of which the spoken reply was most.)
- [x] Set `VOICE_REPLY = false` in `Audio to base64` on request for the voice in, text out test. (Done 5 December 2026: the same voice note answered in 5 s with text and buttons.)
- [x] Read the n8n execution and the function logs for the run; fix anything found; recommit. (Execution 16549 and the function logs matched: no speech attempt, nothing to fix.)
- [x] Open the PR (the user merges).

## Decision, 5 December 2026

Voice in stays on. Voice out stays off (`VOICE_REPLY = false` on the live node and in the backup) because a spoken reply added about 16 s to each turn and the demo needs the fastest reply possible.

## Parked for later

- Faster spoken replies: stream the text first and send the audio after, or a quicker voice than ElevenLabs through OpenRouter, or the CAIMEX voice once the workspace has credits.
- Phone calls: a customer rings the business line and the same assistant answers.
