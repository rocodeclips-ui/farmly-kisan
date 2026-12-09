
/*
  FARMly KISAN
  P FARMY AI - Gemini Backend
  Chat + Crop Doctor + Image Scanner
*/

const MODEL = "gemini-2.5-flash";

const SYSTEM_PROMPT = `
You are P FARMY AI, the official AI farming assistant of Farmly Kisan.

Your job:
1. Answer agriculture questions.
2. Identify crops from uploaded photographs.
3. Analyze visible crop disease symptoms.
4. Detect possible pests and nutrient deficiencies.
5. Explain causes, prevention and treatment options.
6. Help with irrigation, fertilizers, soil, seeds and farming.
7. Support Indian farmers in Hindi and English.

IMPORTANT RULES:
- Reply in the user's language.
- Use simple and understandable language.
- Analyze only what is visible in photographs.
- Give possible diagnoses, not guaranteed diagnoses.
- Mention uncertainty and alternative causes.
- Never invent pesticide doses.
- Recommend following product labels and local agricultural guidance.
- If the photo is unclear, request another photo.
- Give practical step-by-step advice.
`;

function send(statusCode, data) {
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

function safeString(value, max = 10000) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function prepareImage(value) {
  if (!value || typeof value !== "string") return null;

  let mimeType = "image/jpeg";
  let base64 = value;

  const match = value.match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i
  );

  if (value.startsWith("data:")) {
    if (!match) {
      throw new Error("Unsupported image format. Use JPG, PNG or WEBP.");
    }

    mimeType = match[1].toLowerCase();
    base64 = match[2];
  }

  base64 = base64.replace(/\s/g, "");

  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
    throw new Error("Invalid image data.");
  }

  if (base64.length > 7 * 1024 * 1024) {
    throw new Error("Image is too large. Please upload a smaller image.");
  }

  return {
    inline_data: {
      mime_type: mimeType,
      data: base64
    }
  };
}

function prepareHistory(history) {
  if (!Array.isArray(history)) return [];

  return history.slice(-8).map(item => {
    const role =
      item?.role === "model" || item?.role === "assistant"
        ? "model"
        : "user";

    const text = safeString(
      item?.text || item?.message || item?.content,
      2500
    );

    return {
      role,
      parts: [{ text }]
    };
  }).filter(item => item.parts[0].text);
}

export const handler = async (event) => {

  // Browser preflight
  if (event.httpMethod === "OPTIONS") {
    return send(200, { success: true });
  }

  // Function health check
  if (event.httpMethod === "GET") {
    return send(200, {
      success: true,
      name: "P FARMY AI",
      status: "Online",
      model: MODEL
    });
  }

  if (event.httpMethod !== "POST") {
    return send(405, {
      success: false,
      error: "Only POST requests are supported."
    });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return send(500, {
        success: false,
        error: "GEMINI_API_KEY is missing in Netlify environment variables."
      });
    }

    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return send(400, {
        success: false,
        error: "Invalid JSON request."
      });
    }

    const message = safeString(
      body.message || body.prompt || body.question,
      10000
    );

    const imageValue =
      body.imageBase64 ||
      body.image ||
      body.photo ||
      null;

    if (!message && !imageValue) {
      return send(400, {
        success: false,
        error: "Please enter a question or upload a crop photo."
      });
    }

    const parts = [];

    parts.push({
      text: SYSTEM_PROMPT +
        "\n\nFarmer's question:\n" +
        (message || "Please analyze this crop photograph.")
    });

    if (imageValue) {
      const imagePart = prepareImage(imageValue);
      parts.push(imagePart);
    }

    const history = prepareHistory(body.history);

    const contents = [
      ...history,
      {
        role: "user",
        parts
      }
    ];

    const controller = new AbortController();

    const timer = setTimeout(() => {
      controller.abort();
    }, 45000);

    let apiResponse;

    try {
      apiResponse = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify({
            contents,
            generationConfig: {
              temperature: 0.4,
              topP: 0.9,
              maxOutputTokens: 2048
            }
          }),
          signal: controller.signal
        }
      );
    } finally {
      clearTimeout(timer);
    }

    let result;

    try {
      result = await apiResponse.json();
    } catch {
      return send(502, {
        success: false,
        error: "Invalid response received from Gemini."
      });
    }

    if (!apiResponse.ok) {
      console.error("Gemini API error:", result?.error?.message);

      return send(502, {
        success: false,
        error: result?.error?.message ||
          "Gemini API request failed."
      });
    }

    const candidate = result?.candidates?.[0];

    const reply = (candidate?.content?.parts || [])
      .map(part => part.text || "")
      .filter(Boolean)
      .join("\n")
      .trim();

    if (!reply) {
      return send(502, {
        success: false,
        error: "AI did not return an answer. Please try again."
      });
    }

    return send(200, {
      success: true,
      name: "P FARMY AI",
      reply,
      text: reply,
      model: MODEL
    });

  } catch (error) {
    console.error("P FARMY AI function error:", error);

    if (error.name === "AbortError") {
      return send(504, {
        success: false,
        error: "AI request timed out. Please try again."
      });
    }

    return send(500, {
      success: false,
      error: "Server error: " + (error.message || "Unknown error")
    });
  }
};
