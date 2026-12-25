# Order entry
Start with the [project setup](../README.md). The React screen requests the kitchen menu and submits orders through [the API adapter](src/services/api.ts). The saved receipt displays the server total in rupees. Prices travel as integer paise.

For UI development, start the project in Docker first. Run `npm ci` and `npm run dev` here with Node 22. Open http://localhost:5173. Vite proxies requests to the API on port 3003.
