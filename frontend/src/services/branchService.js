import api from "./api";

let activeBranchesRequest = null;

export function getActiveBranches() {
  if (!activeBranchesRequest) {
    activeBranchesRequest = api
      .get("branches/", { skipAuth: true, skipAuthRefresh: true })
      .then(({ data }) => {
        if (!Array.isArray(data)) {
          throw new TypeError("Active branches response must be an array.");
        }
        return data.filter((branch) => branch?.is_active === true);
      })
      .finally(() => {
        activeBranchesRequest = null;
      });
  }

  return activeBranchesRequest;
}
