export const eventId=()=>Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
