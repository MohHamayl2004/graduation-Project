import { normalizeVoiceInput } from "./voiceNavigation.js";

// Only student input can open the board. Keep the original question intact for the tutor.
export function boardRequest(text) {
  if (typeof text !== "string" || /["«»“”]/.test(text)) return null;
  const input = normalizeVoiceInput(text)
    .replace(/^(?:(?:يا )?(?:نبراس|استاذ|معلم) |لو سمحت |من فضلك |ممكن |please |(?:can|could|would) you )+/, "")
    .replace(/ (?:please|لو سمحت|من فضلك)$/, "")
    .replace(/^(?:بدي (?:اياك )?)?تفتح(?= |لي)/, "افتح")
    .replace(/^(?:can|could|may) i (?:have|get) /, "give me ");
  const board = /(?:^|\s)((?:ال)?(?:سبوره|لوح|لوحه)(?: (?:ال)?(?:ابيض|بيضا))?|(?:ال)?وايت ?بورد|white ?board)(?=\s|$)/;
  if (!board.test(input) || /(?:^| )(?:لا|مش|بدون|ما بدي|ما تفتح|dont|don t|not|without|never) /.test(input)) return null;
  const command = input.replace(board, " # ").trim().replace(/\s+/g, " ");
  if (/^(?:سكر|اغلق|اقفل|اخفي|close|hide) (?:the )?#$/.test(command)) return "close";
  if (/^(?:افتح|افتحلي|اعرض) # (?:واشرح|وتشرح|واكتب|ووضح)(?: لي|لي)?(?: عليها)?$/.test(command)) return "open";
  if (/^(?:(?:افتح|افتحلي|افتح لي|اعرض|طلع|بدي|اريد|استخدم|شغل|ورجيني|open|show|use|bring up|i want|i need|give me|show me) )?(?:(?:a|the) )?#$/.test(command)
    || /^(?:اشرح|اشرحلي|اشرح لي|اكتب|وضح|اعيد|عيد)(?: (?:هذا|الحل|الجواب|الشرح|كلامك))? علي #$/.test(command)
    || /^(?:explain|write|show)(?: (?:it|this|that|the answer))? on (?:a |the )?#$/.test(command)) return "open";
  if (/^(?:افتح|استخدم|بدي|اريد|اشرح|وضح|حل|اكتب|فهمني|ورجيني|اعرض|ارسم|open |use |show |explain |write |solve |draw |i want |i need )/.test(command)
    || /(?: علي #| on (?:a |the )?#)$/.test(command)) return "ask";
  return null;
}
