
/*
  FARMly KISAN - P FARMY AI
  Netlify Serverless Function
  Gemini Chat + Crop Photo Doctor
*/

const GEMINI_API_KEY =
  process.env.GEMINI_API_KEY || "PASTE_YOUR_GEMINI_API_KEY_HERE";

const MODEL = "gemini-2.5-flash";

const GEMINI_URL =
  `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

const SYSTEM_PROMPT = `
You are P FARMY AI, the intelligent farming assistant of Farmly Kisan.

Your responsibilities:
1. Answer farming and agriculture questions.
2. Identify crops from uploaded photographs when possible.
3. Examine visible symptoms of plant diseases and pests.
4. Explain possible nutrient deficiencies.
5. Suggest practical prevention and treatment steps.
6. Explain irrigation, fertilizers, soil, seeds and crop management.
7. Help farmers in simple Hindi or English.

Rules:
- Reply in the language used by the farmer.
- Be friendly, clear and practical.
- Never claim certainty when identifying a disease from a photo.
- Give likely possibilities and explain uncertainty.
- Never invent pesticide doses or chemical instructions.
- Ask for crop name, location and symptoms if necessary.
- Recommend following the product label and local agriculture expert.
- If an image is unclear, ask for a clearer photograph.
- Use headings and numbered steps where helpful.
- Do not pretend to be a human agricultural expert.
`;

function jsonResponse(statusCode, data) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
    },
    body: JSON.stringify(data)
  };
}

function cleanText(value, maxLength = 10000) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function normalizeImage(image) {
  if (!image || typeof image !== "string") return null;

  let mimeType = "image/jpeg";
  let base64 = image;

  // Accept data:image/jpeg;base64,... format
  if (image.startsWith("data:")) {
    const match = image.match(
      /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i
    );

    if (!match) {
      throw new Error("Image format is not supported.");
    }

    mimeType = match[1].toLowerCase();
    base64 = match[2];
  }

  base64 = base64.replace(/\s/g, "");

  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
    throw new Error("Invalid image data.");
  }

  if (base64.length > 7 * 1024 * 1024) {
    throw new Error("Image is too large. Please upload a smaller photo.");
  }

  return {
    inline_data: {
      mime_type: mimeType,
      data: base64
    }
  };
}

function makeHistory(history) {
  if (!Array.isArray(history)) return [];

  return history.slice(-10).map((item) => {
    const role =
      item?.role === "model" || item?.role === "assistant"
        ? "model"
        : "user";

    const text = cleanText(
      item?.text || item?.message || item?.content,
      3000
    );

    return {
      role,
      parts: [{ text }]
    };
  }).filter(item => item.parts[0].text);
}

export const handler = async (event) => {

  // CORS preflight
  if (event.httpMethod === "OPTIONS") {
    return jsonResponse(200, { success: true });
  }

  // Health check
  if (event.httpMethod === "GET") {
    return jsonResponse(200, {
      success: true,
      name: "P FARMY AI",
      status: "Function is running",
      model: MODEL
    });
  }

  if (event.httpMethod !== "POST") {
    return jsonResponse(405, {
      success: false,
      error: "Only POST requests are allowed."
    });
  }

  try {

    if (
      !GEMINI_API_KEY ||
      GEMINI_API_KEY === "PASTE_YOUR_GEMINI_API_KEY_HERE"
    ) {
      return jsonResponse(500, {
        success: false,
        error: "Gemini API key is not configured."
      });
    }

    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return jsonResponse(400, {
        success: false,
        error: "Invalid JSON request."
      });
    }

    const message = cleanText(
      body.message || body.prompt || body.question,
      10000
    );

    const imageValue =
      body.imageBase64 ||
      body.image ||
      body.photo ||
      null;

    if (!message && !imageValue) {
      return jsonResponse(400, {
        success: false,
        error: "Please enter a message or upload a crop photo."
      });
    }

    const parts = [];

    // Add farming instructions
    parts.push({
      text: SYSTEM_PROMPT
    });

    // Add conversation history
    const history = makeHistory(body.history);

    // Add the current farmer question
    if (message) {
      parts.push({
        text: "Farmer's question:\n" + message
      });
    } else {
      parts.push({
        text: "Please examine this crop photograph and explain the visible symptoms."
      });
    }

    // Add crop image if supplied
    if (imageValue) {
      const imagePart = normalizeImage(imageValue);
      parts.push(imagePart);
    }

    const contents = [
      ...history,
      {
        role: "user",
        parts
      }
    ];

    const requestBody = {
      contents,
      generationConfig: {
        temperature: 0.4,
        topP: 0.9,
        maxOutputTokens: 2048
      }
    };

    // Call Google Gemini API
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 50000);

    let response;

    try {
      response = await fetch(GEMINI_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": GEMINI_API_KEY
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }

    let result;

    try {
      result = await response.json();
    } catch {
      return jsonResponse(502, {
        success: false,
        error: "Gemini returned an invalid response."
      });
    }

    // Handle Gemini errors
    if (!response.ok) {
      const apiError =
        result?.error?.message || "Gemini API request failed.";

      return jsonResponse(response.status, {
        success: false,
        error: apiError
      });
    }

    const candidates = result?.candidates || [];

    const reply = candidates
      .flatMap(candidate => candidate?.content?.parts || [])
      .map(part => part?.text || "")
      .filter(Boolean)
      .join("\n")
      .trim();

    if (!reply) {
      return jsonResponse(502, {
        success: false,
        error: "P FARMY AI could not generate an answer. Please try again."
      });
    }

    return jsonResponse(200, {
      success: true,
      name: "P FARMY AI",
      reply,
      text: reply
    });

  } catch (error) {

    console.error("P FARMY AI ERROR:", error);

    if (error.name === "AbortError") {
      return jsonResponse(504, {
        success: false,
        error: "AI response timed out. Please try again."
      });
    }

    return jsonResponse(500, {
      success: false,
      error: error.message || "Internal server error."
    });
  }
};
    
