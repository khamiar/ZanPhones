import api from "./api";

// Return the backend response data without inventing pagination or wrappers.
const staffDetailRequests = new Map();

export async function getStaff() {
  const { data } = await api.get("staff/");
  return data;
}

export async function getStaffById(id) {
  const requestKey = String(id);
  if (!staffDetailRequests.has(requestKey)) {
    const request = api
      .get(`staff/${encodeURIComponent(id)}/`)
      .then(({ data }) => data)
      .finally(() => staffDetailRequests.delete(requestKey));
    staffDetailRequests.set(requestKey, request);
  }
  return staffDetailRequests.get(requestKey);
}

export async function createStaff(payload) {
  const { data } = await api.post("staff/", payload);
  return data;
}

export async function updateStaff(id, payload) {
  const { data } = await api.patch(
    `staff/${encodeURIComponent(id)}/`,
    payload,
  );
  return data;
}

export async function activateStaff(id) {
  const { data } = await api.post(
    `staff/${encodeURIComponent(id)}/activate/`,
  );
  return data;
}

export async function deactivateStaff(id) {
  const { data } = await api.post(
    `staff/${encodeURIComponent(id)}/deactivate/`,
  );
  return data;
}
