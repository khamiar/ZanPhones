import api from "./api";

export async function getBranchStock() {
  const { data } = await api.get("stock/");
  if (!Array.isArray(data)) {
    throw new TypeError("Branch stock response must be an array.");
  }
  return data;
}

export async function getActiveProducts() {
  const { data } = await api.get("products/", {
    skipAuth: true,
    skipAuthRefresh: true,
  });
  if (!Array.isArray(data)) {
    throw new TypeError("Product catalog response must be an array.");
  }
  return data;
}

export async function getStockMovements(params = {}) {
  const { data } = await api.get("stock-movements/", { params });
  if (!Array.isArray(data)) {
    throw new TypeError("Stock movement response must be an array.");
  }
  return data;
}

export async function createStockMovement(payload) {
  const { data } = await api.post("stock-movements/", payload);
  return data;
}
