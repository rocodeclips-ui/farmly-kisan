
export const handler = async (event) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  if (event.httpMethod === "GET") {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        name: "P FARMY AI",
        status: "Working"
      })
    };
  }

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ success: false, error: "Method not allowed" })
    };
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured in Netlify");
    }

    const data = JSON.parse(event.body || "{}");
    const message = data.message || "";

    if (!message.trim() && !data.imageBase64) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          error: "Please enter a question or upload a crop photo."
        })
      };
    }

    const parts = [{
      text: `You are P FARMY AI, an expert agricultural assistant for Indian farmers.
Answer in the same language as the user, preferably simple Hindi.
Help with crops, diseases, pests, fertilizers, irrigation, soil, seeds,
weather-related crop care, farming techniques and government agriculture schemes.
Give practical, safe, step-by-step advice.
Never claim certainty from a photo. Explain possible causes and recommend
local agricultural expert confirmation for serious crop problems.
Question: ${message}`
    }];

    if (data.imageBase64) {
      const image = data.imageBase64;
      const match = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);

      if (!match) {
        throw new Error("Invalid image format");
      }

      parts.push({
        inline_data: {
          mime_type: match[1],
          data: match[2]
        }
      });
    }

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" +
      encodeURIComponent(apiKey),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 1500
          }
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error?.message || "Gemini API request failed");
    }

    const reply =
      result.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("") || "माफ़ कीजिए, अभी जवाब नहीं मिल पाया।";

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ success: true, reply })
    };

  } catch (error) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        success: false,
        error: error.message || "Server error"
      })
    };
  }
};
