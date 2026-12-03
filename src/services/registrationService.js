import { collection, getDocs, orderBy, query, where } from "./mysqlData";
import { db } from "./mysqlData";
import { queryDocToRow } from "./firebaseData";

const PSGC_API = "https://psgc.cloud/api/v2";

export async function fetchPsgcItems(path) {
  const response = await fetch(`${PSGC_API}${path}`);
  if (!response.ok) throw new Error("Unable to load Philippine address data.");
  const result = await response.json();
  return Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : [];
}

export async function getRegistrationCounselors() {
  const snap = await getDocs(query(collection(db, "counselorDirectory"), where("active", "==", true), orderBy("name", "asc")));
  return snap.docs.map(queryDocToRow).map(row => ({
    id: row.id,
    counselorId: row.id,
    name: row.name || "",
    department: row.department || "",
    active: row.active === true,
  })).filter(row => row.id && row.name && row.department && row.active);
}
