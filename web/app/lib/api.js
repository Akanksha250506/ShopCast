export const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export async function apiRequest(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API}${path}`, options);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        `ShopCast couldn't reach its API at ${API}. Check that FastAPI is running, NEXT_PUBLIC_API_URL is correct, and WEB_ORIGIN allows this page's origin. Locally, start it with uvicorn main:app --reload from the api folder.`
      );
    }
    throw error;
  }
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    const detail = data?.detail;
    const message = typeof detail === "string" ? detail : detail?.message;
    const error = new Error(message || `The API returned an error (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function downloadFile(path, token, filename) {
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(`ShopCast couldn't reach its API at ${API}.`);
    }
    throw error;
  }
  if (!response.ok) {
    const data = (response.headers.get("content-type") || "").includes("application/json")
      ? await response.json()
      : null;
    const detail = data?.detail;
    const message = typeof detail === "string" ? detail : detail?.message;
    const error = new Error(message || `The API returned an error (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
