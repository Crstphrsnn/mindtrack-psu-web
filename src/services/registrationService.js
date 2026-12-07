import { collection, getDocs, orderBy, query, where } from "./mysqlData";
import { db } from "./mysqlData";
import { queryDocToRow } from "./firebaseData";

export { fetchPsgcItems } from "./psgcFetch.mjs";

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
