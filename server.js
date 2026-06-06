require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const SibApiV3Sdk = require("sib-api-v3-sdk");

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

const history = {};

function limit25Words(text) {
  return text.trim().split(/\s+/).slice(0, 25).join(" ");
}

function wordCount(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

async function sendEmail(toEmail, advertisement) {
  const client = SibApiV3Sdk.ApiClient.instance;
  client.authentications["api-key"].apiKey = process.env.BREVO_API_KEY;

  const emailApi = new SibApiV3Sdk.TransactionalEmailsApi();
  const email = new SibApiV3Sdk.SendSmtpEmail();

  email.sender = {
    name: "AI Advertising Agent",
    email: process.env.SENDER_EMAIL,
  };

  email.to = [{ email: toEmail }];
  email.subject = "Your New Advertisement Is Ready!";
  email.htmlContent = `
    <h2>Your AI Advertisement</h2>
    <p>${advertisement}</p>
    <p><b>Words:</b> ${wordCount(advertisement)}</p>
  `;

  await emailApi.sendTransacEmail(email);
}

app.get("/", (req, res) => {
  res.send("AI Advertising Agent server is running");
});

app.post("/ai_agent", async (req, res) => {
  const { PROMPT, GENERE, EMAIL, USER_ID } = req.body;

  if (!PROMPT || !GENERE || !EMAIL || !USER_ID) {
    return res.status(400).json({
      success: false,
      error: "PROMPT, GENERE, EMAIL and USER_ID are required",
    });
  }

  if (!history[USER_ID]) {
    history[USER_ID] = [];
  }

  let advertisement = "";
  let aiSource = "Gemini";

  try {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

    const model = genAI.getGenerativeModel({
      model: "gemini-2.0-flash",
    });

    const aiPrompt = `
You are an AI Advertising Agent.
Create one short advertisement.

Product or service: ${PROMPT}
Advertising style: ${GENERE}
Previous prompts from this user: ${history[USER_ID].join(", ")}

Rules:
- Maximum 25 words.
- Return only the advertisement text.
- No explanations.
`;

    const result = await model.generateContent(aiPrompt);
    advertisement = result.response.text();
  } catch (error) {
    aiSource = "Fallback";

    advertisement = `Discover ${PROMPT} today with a ${GENERE} style! A perfect choice that grabs attention and makes people interested.`;
  }

  advertisement = limit25Words(advertisement);

  history[USER_ID].push(PROMPT);

  if (history[USER_ID].length > 20) {
    history[USER_ID].shift();
  }

  let emailStatus = "sent";

  try {
    await sendEmail(EMAIL, advertisement);
  } catch (emailError) {
    emailStatus = "failed: " + emailError.message;
  }

  res.json({
    success: true,
    message: "Advertisement generated successfully",
    advertisement,
    wordCount: wordCount(advertisement),
    aiSource,
    emailStatus,
    sentTo: EMAIL,
    userId: USER_ID,
    history: history[USER_ID],
  });
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});