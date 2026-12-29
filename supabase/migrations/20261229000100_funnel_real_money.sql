-- Funnel (2026-12-29): 4 wallets filled in the real money sign-up between 17 and 19 December and none
-- of them ever ran a real money agent, and nothing showed where they stopped. Two events measure it:
--
--   real_money_view  sent by the browser: the sign-up form was shown ("form <venue>"), or the
--                    "log in with email or Google" step was shown ("wallet_block" to a browser
--                    wallet login, "login_prompt" when logged out)
--   real_money_step  recorded by /api/live/setup only: "apply <venue>", "prepare", "confirm"
--
-- launch_ok with detail "live" (already recorded) is the last step.

alter table funnel_events drop constraint funnel_events_event_check;
alter table funnel_events add constraint funnel_events_event_check
  check (event in ('studio_view', 'preset_pick', 'launch_click', 'login_ok', 'login_dismiss', 'launch_ok', 'first_agent_cta', 'real_money_view', 'real_money_step'));
