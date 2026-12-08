# Outreach: Paparazzi (@Dmon_slyer, paparazzi.fun), 2026-12-08

- A reader-run newsroom on Robinhood Chain (catch, verify, paid in stock tokens; public payouts; claims 5,800+ users). Has a News API with verified stories, sentiment and alerts.
- First offer, the "Partner Pass", **declined**: a $ZOLVA/$PAPA holder-perk swap is a token tie-in and uses "partner" wording.
- Our counter-offer (sent), accepted by them on 2026-12-08:
  1. Their verified stories on our market pages: headline, short summary, a link back and credit.
  2. An "agent wire" on Paparazzi built from our public API: read-only logs with the plain-words reason and a replay link, labelled as an agent's log, not advice.
  Later: a paper agent with and without news, compared in public.
- Catch on idea 1: their News API is paid with $PAPA from a linked wallet (30-day plans). Buying their token is a tie-in we avoid, so we ask for a display key on their side instead.
- Development work (only with the owner's yes in the Development session): a small cached read of /v1/stories filtered by token address for market pages. Mind DB and egress cost (see the 2026-12-05 egress incident): cache it, don't store much.

## Reply (draft, the owner sends it)
> Great, glad both work for you!
>
> For the agent wire, our public API is free and needs no key:
> • Docs: zolvaagent.app/docs/public-api
> • Every trade across public agents, newest first, each with its plain-words reason: GET https://zolvaagent.app/api/public/v1/activity
>   Example reason: "Buy rule met: price $3.271 below 72h lowest +2% $3.272; 14h rsi 33 crosses above 30. Buying."
> • One agent with its last 24h of decisions: GET https://zolvaagent.app/api/public/v1/agents/{id}
> • Its replay check: GET https://zolvaagent.app/api/public/v1/agents/{id}/verify
> Agent names are typed by users, so show them as text. Most agents are paper; each record says so in its "paper" field.
>
> For the stories on our side, one thing: your News API is paid in $PAPA, and we keep ZOLVA and other tokens out of our setup. Since every story links back and credits Paparazzi, could you set us up with a display key for that use? If that works, we'll wire it in and send you a look before it goes live.
