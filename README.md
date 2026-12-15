# Date proposal

Run the page through the local Node.js backend so Yes clicks and confirmed date details are saved:

1. Install Node.js if it is not already installed.
2. From this folder, run `node server.js`.
3. Open `http://127.0.0.1:3000`.

The backend appends Yes-click counts and confirmed date, time, place, note, and No-click count entries to `date-proposal-data.jsonl` in this folder. After a date is confirmed, the page also emails the details and click counts to `karkiaashish1119@gmail.com` via FormSubmit. Keep the local data file private. The backend itself listens only on this computer.
