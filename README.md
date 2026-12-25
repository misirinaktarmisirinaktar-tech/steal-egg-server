# Steal an Egg: Night Nests — Multiplayer Server

## Deploy on Render
1. Put `server.js` and `package.json` in the root of a GitHub repository.
2. In Render, choose **New → Web Service** and connect that repository.
3. Use:
   - Runtime: Node
   - Build command: `npm install`
   - Start command: `npm start`
4. Deploy. Render will provide an HTTPS URL.
5. Test `https://YOUR-SERVICE.onrender.com/health`.
6. In Astrocade, open the game's Settings and paste the service URL into
   **Multiplayer server URL**, then save and reopen the game.

## Important limitations
This is a basic room-server prototype, not production-ready multiplayer.
It does not yet validate whether a player is physically near an egg, and it
does not persist player data or scores. Keep it private for testing; do not
use it for public competitive play until server-side game-rule validation,
authentication/rate limits, and persistence are implemented.
