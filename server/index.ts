import "dotenv/config";
import { app } from "./app";
const port = Number(process.env.PORT || 3001);
const server = app.listen(port, "127.0.0.1", () =>
  console.log(`WhatIf AI ready at http://127.0.0.1:${port}`),
);
server.on("error", (error) => {
  console.error("Server could not start:", error.message);
  process.exitCode = 1;
});
