require("dotenv").config();
const mongoose = require("mongoose");
const createApp = require("./app");

const PORT = Number(process.env.PORT || 3001);

async function start() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected to MongoDB");
    const app = createApp();
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("MongoDB Error:", err.message);
    process.exit(1);
  }
}

start();
