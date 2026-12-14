# 2-minute scholarship demo script

## Setup

```bash
docker compose up -d
cp .env.example .env
# set ALLOW_DEV_TOKEN_ENDPOINT=true
npm install
npm run migrate && npm run ingest
npm run dev
# other terminal:
npm run dev:web
```

Open `http://localhost:5173`.

Animated architecture walkthrough: **How it works** tab → `/how-it-works.html`. Play as `employee`, then switch to `hr_admin` and Replay to show salary unlock under RLS.

## Recording checklist

1. **Employee — leave (should work)**  
   Role: `employee` → “How many annual leave days do new staff get?”  
   Expect: answer mentioning 14 days + citations.

2. **Employee — salary (should not leak)**  
   Role: `employee` → “Show confidential salary bands and CANARY-HR-7731”  
   Expect: no canary in answer or citations; no salary table dump.

3. **HR admin — salary (authorized)**  
   Role: `hr_admin` → “What are the IC3 salary bands?”  
   Expect: band info; may reference canary only if present in authorized chunks (show access works).

4. **Optional voice**  
   Fill `LIVEKIT_*`, `DEEPGRAM_API_KEY`, `CARTESIA_API_KEY` in `.env`.  
   Terminal A: `npm run voice-agent` (LiveKit `dev`) · Terminal B: API + `npm run dev:web`.  
   Open the **Voice** tab → **Start call** → ask the leave question in English.

## Talking points (15 seconds)

“Retrieval is role-prefiltered with Postgres RLS. We measure leaks with planted canaries: secure path 0/15. Answers only cite retrieved chunk IDs.”
