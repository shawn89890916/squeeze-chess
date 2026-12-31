# Persistent two-player room — design research (2026-12-31)

Twenty official product/help references were reviewed. The examples support individual design patterns; not every product implements all of our desired behavior.

| Case | Official reference | Design takeaway |
|---|---|---|
| Board Game Arena | https://l.boardgamearena.com/faq | Waiting table / readiness separates joining from starting. |
| Tabletopia | https://help.tabletopia.com/knowledge-base/starting-games-and-inviting-players/ | Invite by room URL, guest seats, clear roles. |
| PlayingCards.io | https://playingcards.io/docs/overview | Synchronized table and reusable private room. |
| Jackbox | https://support.jackboxgames.com/hc/en-us/articles/15794759479959-How-do-I-join-a-game | Lightweight join flow from another device. |
| Plato | https://platoapp.com/en/news?page=15 | Game invites and social connections need not be tied to one match. |
| Discord Activities | https://support.discord.com/hc/en-us/articles/21334461140375-Using-Apps-on-Discord | Social chat context persists across activities. |
| Steam Remote Play Together | https://store.steampowered.com/remoteplay | Distinguish roster/participant controls from gameplay. |
| Lichess | https://lichess.org/page/blind-mode-guide | Challenge link and explicit acceptance. |
| Chess.com | https://support.chess.com/en/articles/8614138-how-do-i-open-a-chat-window-with-my-friend | Conversation across navigation; accept/decline for mutually disruptive choices. |
| Codenames Online | https://codenames.game/ | Room-first entrance, link to share, configure game separately. |
| Roblox Party | https://en.help.roblox.com/hc/en-us/articles/32461054421012-Party-FAQ | Group remains together across experiences and communicates privately. |
| Minecraft Realms | https://www.minecraft.net/en-us/play-with-friends | Stable group identity and durable private group. |
| Epic Parties | https://www.epicgames.com/help/c-36624475/c-35761596/epic-parties-faq-a22007555 | Party chat independent of active game. |
| Nintendo Switch 2 GameChat | https://en-americas-support.nintendo.com/app/answers/detail/a_id/68390 | Preserve the social layer during changes in game. |
| Kosmi | https://kosmi.io/virtual-game-night/ | Browser room first, invite friends, select activities. |
| Gartic Phone | https://garticphone.com/en | Clear waiting lobby with selectable modes. |
| GeoGuessr Party | https://www.geoguessr.com/organizations | Share code/link and pick a mode/map. |
| skribbl | https://skribbl.io/ | Private room, settings, chat and hidden answers. |
| Kahoot | https://support.kahoot.com/hc/en-us/articles/115016055107-Live-game-settings | Join link/PIN and distinct ready/start interaction. |
| Among Us | https://www.innersloth.com/a-match-made-in-update-16-0-0-emergency-meeting-40/ | Visibility of room settings and lobby state before a match. |

## Chosen interaction contract
- The room is a stable private invitation, two authenticated seats, and room message history. The game is a replaceable match inside it.
- Either player can select another game or variant. Active match changes require the other player's explicit agreement; neither player owns unilateral restart powers.
- On acceptance the match is replaced and its revision changes; both seats, invite URL, and room messages remain. Declining leaves the current board untouched.
- Room message board is a compact collapsible panel, preserving board space on phone. Plain text only, bounded retention and flood limit. Hidden information stays private at the server.
- Preserve each site's original visual design, mobile responsive behavior and offline modes. For the strategy collection, default to online room lobby and label local two-player mode explicitly; no automatic room creation until requested to keep free quotas low.
- Avoid unnecessary background polling; pause on hidden tabs and back off on failures. Reconnect using the retained room token in the same browser session.
