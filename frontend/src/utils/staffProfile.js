const EDITABLE_PROFILE_FIELDS = new Set(["email", "first_name", "last_name"]);

export function buildStaffProfileUpdatePayload(form) {
  const payload = { email: form.email.trim() };
  for (const field of ["first_name", "last_name"]) {
    const value = form[field].trim();
    if (value) payload[field] = value;
  }

  // Guard the payload shape so future form additions cannot leak protected data.
  if (Object.keys(payload).some((field) => !EDITABLE_PROFILE_FIELDS.has(field))) {
    throw new TypeError("Staff profile update contains an unsupported field.");
  }
  return payload;
}
