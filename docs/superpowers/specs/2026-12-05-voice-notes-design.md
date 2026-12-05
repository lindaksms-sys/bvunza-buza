# Voice notes on WhatsApp, design (5 December 2026)

## Intent

A customer records a WhatsApp voice note in Shona, Ndebele or English and Bvunza Buza carries on the order or booking as if they'd typed it. The AI answers with its usual text and tap buttons and, because the customer spoke, also with a voice note in the customer's language. It's the demo moment for the Econet E-Novate submission: "Ndoda sadza nenyama, pickup" spoken into the phone, an order on the kitchen board.

## Goals

- Voice notes reach the AI for Kwa Gogo and Mai Tino with no new setup for the customer.
- The AI replies by voice as well as text whenever the customer used voice.
- Staff see what the customer said in the Inbox, marked as a voice note.
- Nothing breaks for the other demo businesses on the same WhatsApp number.

## Non-goals and anti-goals

- No phone calls (separate track, needs a 2,000 users a day messaging limit and a voice server).
- No microphone in the web widget yet. The chat function accepts audio from any channel so it can come later.
- A voice note must never place an order on a misheard word: the existing confirm step stays.
- Secrets don't move. The WhatsApp token stays in n8n, the CAIMEX key stays in the edge function.

## Constraints

- CAIMEX speech models: `languages-lab-stt-large-1.3` (transcription, hosted in Zimbabwe, 25 MB file cap) and `languages-lab-tts-large-1.3` (speech, 4,096 characters). OpenAI-style endpoints `/v1/audio/transcriptions` (multipart) and `/v1/audio/speech` (JSON). Fallbacks `whisper-1` and `gpt-4o-mini-tts`.
- WhatsApp voice note bubbles need Ogg Opus with the `voice` flag; MP3, AAC or AMR send as a plain audio message, still playable. The speech endpoint's output formats are untested, so the builder tries Opus, then MP3, and falls back to a plain audio message.
- A voice note only routes to Bvunza Buza when the phone sent GOGO or TINO in the last 24 hours, the same rule as text today. The keyword can't be read from audio without transcribing every demo user's voice note, so first contact stays typed.
- Total round trip is transcription plus model plus speech, so n8n's timeout on the chat call goes up to 120 seconds.

## Approaches considered

1. **Transcribe in n8n.** n8n downloads the audio and calls CAIMEX itself, then sends text to the chat function. Rejected: the CAIMEX key would have to be copied into n8n, and the web widget could never reuse it.
2. **Chat function downloads from Meta.** n8n passes the media id; the function fetches it from the Graph API. Rejected: the WhatsApp token would have to be copied into Supabase.
3. **n8n downloads, the chat function transcribes and speaks.** (Chosen.) n8n already holds the WhatsApp token, so it downloads the bytes and sends them to the chat function. The function already holds the CAIMEX key, so it transcribes, runs the model and generates the voice reply. The voice reply is stored in a public Supabase Storage bucket and sent to WhatsApp by link, so no audio travels back through n8n.

## The design

### n8n, live workflow "WA Demo · Agent" (Nqoms8nVSCYtvJ1u)

- **Read message**: when `msg.type === 'audio'`, set `audio = { id, mime_type, voice }`. Everything else unchanged, so the demo businesses still treat audio as unsupported.
- After **To Bvunza?** (true branch), new nodes: **Voice note?** (IF on `audio.id`) then **Get media URL** (GET `graph.facebook.com/v23.0/{id}`, WhatsApp token) then **Download audio** (GET the returned URL as a file, same token) then **Audio to base64** (Code). Both branches end at **Bvunza chat**.
- **Bvunza chat**: body gains `audio: { base64, mime_type }` when present; timeout 120 s.
- **Bvunza payloads**: when the response has `voice_reply_url`, emit an audio payload (`type: 'audio', audio: { link }`) before the text or interactive payload.
- The repo backup `n8n/backup-WA-Demo-Agent-2026-12-04.json` is replaced by a fresh export, verify token placeholder kept.

### Chat function `supabase/functions/chat/index.ts`

- Request: `text` may be empty when `audio` is given. Decoded audio over 5 MB is refused.
- Transcribe with `languages-lab-stt-large-1.3`, falling back to `whisper-1`. The request `prompt` lists the business's dish names to steer spelling. Empty transcript: reply with a fixed "I couldn't hear that, please type or try again" line in Shona, Ndebele and English, store the customer message as a voice note that wasn't understood, skip the model, audit it.
- Store the customer message as `🎤 ` plus the transcript. The system prompt tells the model that lines starting with 🎤 were transcribed voice notes and may contain small spelling mistakes.
- When the turn came from audio and the AI replied (not a staff handover), generate speech from the reply text with `languages-lab-tts-large-1.3` (fallback `gpt-4o-mini-tts`), language hint from a small Shona, Ndebele and English word-list check on the reply. Upload to Storage bucket `voice-replies` under `{conversation_id}/{message_id}.{ext}` and return `voice_reply_url` and `voice_reply_mime`. Any speech failure is logged and the text reply still goes out.
- Response gains `transcript` (what was heard) and `voice_reply_url`.
- Request accepts `voice_reply: false` to skip the spoken reply (voice in, text out). n8n sets it from a `VOICE_REPLY` constant in the **Audio to base64** node so it can be switched for testing without a deploy.
- Audit: `tools_called` gains `transcribe_audio` and `speak_reply`, and the model column records the speech models used alongside the chat model.

### Storage

- Public bucket `voice-replies`, created by migration. Files are small (a few hundred KB) and can be cleaned up later by a nightly job, which is out of scope.

## Left to the builder

- Exact speech output format once the endpoint is tried with the real key.
- Whether the Language Labs transcription needs a `language` hint or detects it; start without.
- Base64 conversion in the n8n Code node (binary helper), tested on the live instance.
- Delivery check: a real voice note from a phone, in Shona, ending in an order on the kitchen board, with the voice reply heard on the phone.
