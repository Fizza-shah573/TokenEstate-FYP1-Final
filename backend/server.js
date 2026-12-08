// Starts the TokenEstate API: connect to MongoDB, then listen.
require("dotenv").config();

const connectDB = require("./config/db");
const app = require("./app");

connectDB();

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log(`   Phase: FYP-1 Final  |  CORS: manual headers  |  http://localhost:${PORT}/api/health`);
  console.log(`TokenEstate server running on port ${PORT}`);
});

// If another copy of the project is already on this port, say so loudly.
// Failing quietly here is how you end up debugging the wrong server: the old
// one keeps answering, and every change you make appears to do nothing.
server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`\nPort ${PORT} is already in use - another server is running there.`);
    console.error("This one (FYP-1 Final) did NOT start, so anything on that port is a different copy.");
    console.error("Stop it first:  Windows  taskkill /F /IM node.exe");
    console.error("                macOS/Linux  lsof -ti:" + PORT + " | xargs kill\n");
    process.exit(1);
  }
  throw err;
});
