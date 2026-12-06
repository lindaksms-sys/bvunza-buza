# YouTube upload text for the demo film

## Title

Bvunza Buza: an AI customer desk for Zimbabwean SMEs (Econet E-Novate 2026 demo)

## Description

Bvunza Buza means "ask" in Shona and Ndebele. It's an AI customer desk for small businesses in Zimbabwe: customers chat on WhatsApp or a web widget in Shona, Ndebele or English, and the AI answers menu questions, takes orders, books tables and appointments and hands over to a person when it should.

This is the demo for the Econet E-Novate Hackathon 2026, SME category. Everything in the film is the live product. The two chats are real recordings of the web widget, not mock-ups.

What you'll see
0:00 The problem: a busy kitchen and a phone full of unanswered messages
0:09 Kwa Gogo (Gogo's Kitchen): a customer orders sadza and beef stew in Shona, from menu to confirmed order
0:44 The order lands on the kitchen board in real time
0:52 Mai Tino Hair Studio: a customer books gel nails with Nomsa, offered only the times she's actually free
1:28 The booking on the salon's appointments page
1:35 Built to be trusted: prices come from the database, ID numbers and PINs are stripped before the AI sees them, allergies and complaints go to a person
1:46 Your customers speak Shona and Ndebele. Now your business does too.

Try it
Web: https://bvunza.creativehauz.space
WhatsApp: +263 71 349 6289, start your message with GOGO (restaurant) or TINO (salon)
Code: https://github.com/lindaksms-sys/bvunza-buza

How it's built
Vite, React and TypeScript on Cloudflare Pages. Supabase for the database, auth, realtime and edge functions. The AI runs on CAIMEX, hosted in Zimbabwe (DeepSeek V4 Flash). Server-side prices, sold-out checks, table capacity and handover to staff are all enforced by the backend, never by the model.

Team Bvunza Buza, OtherBrands Investments (Private) Limited trading as Kiscon Trading.

## Tags (paste into the Tags box, comma separated)

Bvunza Buza, Zimbabwe, SME, WhatsApp, AI customer service, Shona, Ndebele, CAIMEX, Econet E-Novate, hackathon, Supabase, restaurant ordering, salon booking, Harare, small business

## Settings

- Visibility: Unlisted is fine for Devpost (judges open the link directly). Public also works.
- Audience: not made for kids.
- Category: Science & Technology.
- Subtitles: upload `captions-en.srt` under Subtitles, language English. The film has no voice-over, so the captions carry the on-screen lines for accessibility and search.
- Thumbnail: use `devpost/01-thumbnail.png` from the repo if YouTube asks for one.

Then paste the video link into the Devpost "Video demo link" field.
