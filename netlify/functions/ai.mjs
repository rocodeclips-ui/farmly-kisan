
export const handler = async (event) => {
  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      success: true,
      name: "P FARMY AI",
      status: "Function Working!"
    })
  };
};
