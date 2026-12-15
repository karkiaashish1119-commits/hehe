const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT) || 3000;
const DATA_FILE = path.join(__dirname, "date-proposal-data.jsonl");
const MAX_BODY_BYTES = 8192;
let yesClickCount = 0;
let writeQueue = Promise.resolve();

function sendJson(response, status, data) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(data));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;

    request.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
      } else {
        chunks.push(chunk);
      }
    });
    request.on("end", () => {
      if (tooLarge) {
        reject(Object.assign(new Error("Request body is too large"), { status: 413 }));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("Invalid JSON"), { status: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function appendRecord(record) {
  return fs.promises.appendFile(DATA_FILE, JSON.stringify(record) + "\n", "utf8");
}

function recordYesClick() {
  const operation = writeQueue.then(async () => {
    const clickNumber = yesClickCount + 1;
    await appendRecord({
      type: "yes_click",
      clickNumber,
      recordedAt: new Date().toISOString()
    });
    yesClickCount = clickNumber;
    return clickNumber;
  });
  writeQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

async function loadClickCount() {
  let contents;
  try {
    contents = await fs.promises.readFile(DATA_FILE, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  for (const line of contents.split("\n")) {
    if (!line) continue;
    const record = JSON.parse(line);
    if (record.type === "yes_click") yesClickCount++;
  }
}

async function handleApi(request, response, pathname) {
  if (request.method !== "POST") {
    sendJson(response, 405, { error: "Method not allowed" });
    return;
  }

  let data;
  try {
    data = await readJson(request);
  } catch (error) {
    sendJson(response, error.status || 400, { error: error.message });
    return;
  }

  if (pathname === "/api/yes-click") {
    try {
      const clickNumber = await recordYesClick();
      sendJson(response, 201, { saved: true, clickNumber });
    } catch (error) {
      console.error("Could not save Yes click:", error.message);
      sendJson(response, 500, { error: "Could not save Yes click" });
    }
    return;
  }

  if (pathname === "/api/date-confirmation") {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      sendJson(response, 400, { error: "Invalid date confirmation" });
      return;
    }

    const validDate = typeof data.date === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(data.date) &&
      data.date >= "2083-08-12" &&
      data.date <= "2083-08-30";
    const validTime = typeof data.time === "string" &&
      /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(data.time);
    const validPlace = typeof data.place === "string" &&
      data.place.length > 0 &&
      data.place.length <= 100;
    const validNote = typeof data.note === "string" && data.note.length <= 2000;
    const validYesClickNumber = Number.isInteger(data.yesClickNumber) &&
      data.yesClickNumber > 0 &&
      data.yesClickNumber <= yesClickCount;
    const validNoClickCount = Number.isInteger(data.noClickCount) &&
      data.noClickCount >= 0 &&
      data.noClickCount <= 10000;

    if (!validDate || !validTime || !validPlace || !validNote || !validYesClickNumber || !validNoClickCount) {
      sendJson(response, 400, { error: "Invalid date confirmation" });
      return;
    }

    try {
      await appendRecord({
        type: "date_confirmation",
        date: data.date,
        time: data.time,
        place: data.place,
        note: data.note,
        yesClickNumber: data.yesClickNumber,
        noClickCount: data.noClickCount,
        recordedAt: new Date().toISOString()
      });
      sendJson(response, 201, { saved: true });
    } catch (error) {
      console.error("Could not save date confirmation:", error.message);
      sendJson(response, 500, { error: "Could not save date confirmation" });
    }
    return;
  }

  sendJson(response, 404, { error: "Not found" });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${HOST}:${PORT}`);
  if (url.pathname.startsWith("/api/")) {
    await handleApi(request, response, url.pathname);
    return;
  }

  if (request.method !== "GET") {
    response.writeHead(405, { Allow: "GET" });
    response.end("Method not allowed");
    return;
  }

  if (url.pathname !== "/" && url.pathname !== "/date-proposal.html") {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  fs.readFile(path.join(__dirname, "date-proposal.html"), (error, content) => {
    if (error) {
      console.error("Could not serve date-proposal.html:", error.message);
      response.writeHead(500);
      response.end("Could not load the date proposal page");
      return;
    }
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store"
    });
    response.end(content);
  });
});

loadClickCount().then(() => {
  server.listen(PORT, HOST, () => {
    console.log(`Date proposal server running at http://${HOST}:${PORT}`);
    console.log(`Saved entries: ${DATA_FILE}`);
  });
}).catch(error => {
  console.error("Could not load saved date proposal data:", error.message);
  process.exitCode = 1;
});
