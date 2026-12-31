import { createElement, Fragment, useSyncExternalStore, type ReactNode } from 'react'
import { day, setLocale } from './format'
import type { Lang } from './types'
import { SERVER, WORDS } from './words'

/**
 * English text is the key, so a missing translation falls back to readable English.
 * Field and client words are here. Office screens and server messages are in words.ts, one line each.
 * [Marathi, Hindi]
 */
const D: Record<string, [string, string]> = {
  // Navigation
  Overview: ['आढावा', 'सारांश'], Today: ['आज', 'आज'], Projects: ['प्रकल्प', 'प्रोजेक्ट'], Finance: ['हिशोब', 'हिसाब'], Materials: ['साहित्य', 'सामग्री'], Approvals: ['मंजुरी', 'मंज़ूरी'],
  Team: ['टीम', 'टीम'], Settings: ['सेटिंग्ज', 'सेटिंग'], More: ['आणखी', 'और'], Home: ['मुख्य', 'होम'], Progress: ['प्रगती', 'प्रगति'], Documents: ['कागदपत्रे', 'दस्तावेज़'], Payments: ['पेमेंट', 'भुगतान'], Messages: ['संदेश', 'संदेश'],
  Tasks: ['कामे', 'काम'], Reports: ['अहवाल', 'रिपोर्ट'], Money: ['पैसे', 'पैसे'], Labour: ['कामगार', 'मज़दूर'], Issues: ['अडचणी', 'समस्याएँ'], Photos: ['फोटो', 'फ़ोटो'], Client: ['ग्राहक', 'ग्राहक'], Workers: ['कामगार', 'मज़दूर'],
  // Quick actions
  'Daily report': ['रोजचा अहवाल', 'दैनिक रिपोर्ट'], Attendance: ['हजेरी', 'हाज़िरी'], 'Add photos': ['फोटो जोडा', 'फ़ोटो जोड़ें'], 'Request material': ['साहित्य मागवा', 'सामग्री मँगाएँ'], 'Report an issue': ['अडचण कळवा', 'समस्या बताएँ'], 'Add a bill': ['बिल जोडा', 'बिल जोड़ें'],
  'What do you want to add?': ['काय जोडायचे आहे?', 'क्या जोड़ना है?'], Project: ['प्रकल्प', 'प्रोजेक्ट'], Date: ['तारीख', 'तारीख'], Save: ['जतन करा', 'सेव करें'], Send: ['पाठवा', 'भेजें'], Cancel: ['रद्द करा', 'रद्द करें'], Close: ['बंद करा', 'बंद करें'],
  // Today
  'Good morning': ['शुभ सकाळ', 'सुप्रभात'], 'Good afternoon': ['नमस्कार', 'नमस्ते'], 'Good evening': ['शुभ संध्याकाळ', 'शुभ संध्या'], 'Your work today': ['तुमचे आजचे काम', 'आपका आज का काम'], 'Nothing due. Enjoy the quiet.': ['सध्या काही काम बाकी नाही.', 'अभी कोई काम बाकी नहीं है।'],
  'Report sent': ['अहवाल पाठवला', 'रिपोर्ट भेजी गई'], 'Report not sent yet': ['अहवाल पाठवायचा आहे', 'रिपोर्ट भेजनी है'], 'workers today': ['कामगार आज', 'मज़दूर आज'], 'My sites': ['माझ्या साइट', 'मेरी साइट'],
  // Daily report
  'What was finished today?': ['आज काय पूर्ण झाले?', 'आज क्या पूरा हुआ?'], 'What is still going on?': ['कोणते काम सुरू आहे?', 'कौन सा काम चल रहा है?'], 'Is anything stopping work?': ['काम कशामुळे थांबले आहे?', 'काम किस वजह से रुका है?'], 'Plan for tomorrow': ['उद्याचे नियोजन', 'कल की योजना'],
  Weather: ['हवामान', 'मौसम'], Clear: ['स्वच्छ', 'साफ़'], Cloudy: ['ढगाळ', 'बादल'], Rain: ['पाऊस', 'बारिश'], Hot: ['उष्ण', 'गर्म'], 'Someone was hurt or nearly hurt': ['कोणाला इजा झाली किंवा होता होता वाचली', 'किसी को चोट लगी या लगते-लगते बची'], 'Send report': ['अहवाल पाठवा', 'रिपोर्ट भेजें'],
  'Tap the mic and speak': ['माइक दाबा आणि बोला', 'माइक दबाएँ और बोलें'], Listening: ['ऐकत आहे', 'सुन रहे हैं'], 'Take or choose photos': ['फोटो काढा किंवा निवडा', 'फ़ोटो लें या चुनें'], Caption: ['फोटोचे वर्णन', 'फ़ोटो का विवरण'], 'Add details': ['तपशील जोडा', 'जानकारी जोड़ें'],
  // Attendance
  Present: ['हजर', 'हाज़िर'], 'Half day': ['अर्धा दिवस', 'आधा दिन'], Absent: ['गैरहजर', 'ग़ैरहाज़िर'], 'All present': ['सर्व हजर', 'सब हाज़िर'], Overtime: ['जादा तास', 'ओवरटाइम'], 'Without names': ['नावाशिवाय', 'बिना नाम'], 'By name': ['नावानुसार', 'नाम से'], 'Save attendance': ['हजेरी जतन करा', 'हाज़िरी सेव करें'],
  'Find a worker': ['कामगार शोधा', 'मज़दूर खोजें'], 'Add worker': ['कामगार जोडा', 'मज़दूर जोड़ें'], 'Just count people by trade. Their contractor bills you.': ['फक्त कामानुसार संख्या लिहा. बिल ठेकेदार देईल.', 'बस काम के हिसाब से गिनती लिखें। बिल ठेकेदार देगा।'], 'At another site': ['दुसऱ्या साइटवर', 'दूसरी साइट पर'],
  Mason: ['गवंडी', 'राजमिस्त्री'], Helper: ['मदतनीस', 'हेल्पर'], Carpenter: ['सुतार', 'बढ़ई'], 'Bar bender': ['सळई कामगार', 'सरिया मिस्त्री'], Electrician: ['इलेक्ट्रिशियन', 'बिजली मिस्त्री'], Plumber: ['प्लंबर', 'प्लंबर'], Painter: ['रंगारी', 'पेंटर'],
  // Material, issue, bill
  Material: ['साहित्य', 'सामग्री'], 'How much?': ['किती?', 'कितना?'], 'Needed by': ['कधीपर्यंत हवे', 'कब तक चाहिए'], Note: ['टीप', 'नोट'], 'Send request': ['मागणी पाठवा', 'माँग भेजें'], 'In stock here': ['येथे शिल्लक', 'यहाँ स्टॉक'],
  'What is wrong?': ['काय अडचण आहे?', 'क्या समस्या है?'], 'What kind?': ['कोणत्या प्रकारची?', 'किस तरह की?'], Quality: ['गुणवत्ता', 'गुणवत्ता'], Safety: ['सुरक्षा', 'सुरक्षा'], Delay: ['उशीर', 'देरी'], Design: ['डिझाइन', 'डिज़ाइन'], Other: ['इतर', 'अन्य'], 'How serious?': ['किती गंभीर?', 'कितनी गंभीर?'], Low: ['कमी', 'कम'], Medium: ['मध्यम', 'मध्यम'], High: ['जास्त', 'ज़्यादा'],
  'More detail': ['अधिक माहिती', 'और जानकारी'], 'Send issue': ['अडचण पाठवा', 'समस्या भेजें'], Amount: ['रक्कम', 'रक़म'], Category: ['प्रकार', 'श्रेणी'], 'Paid to': ['कोणाला', 'किसको'], 'Photo of the bill': ['बिलाचा फोटो', 'बिल का फ़ोटो'], 'Save bill': ['बिल जतन करा', 'बिल सेव करें'],
  // Status
  'To do': ['करायचे', 'करना है'], 'In progress': ['सुरू', 'चालू'], 'Waiting for material': ['साहित्याची वाट', 'सामग्री का इंतज़ार'], 'Waiting for approval': ['मंजुरीची वाट', 'मंज़ूरी का इंतज़ार'], Blocked: ['थांबले', 'रुका हुआ'], Done: ['पूर्ण', 'पूरा'], Verified: ['तपासले', 'जाँचा गया'],
  Paid: ['दिले', 'भुगतान हुआ'], 'Part paid': ['अर्धवट दिले', 'आंशिक भुगतान'], Unpaid: ['बाकी', 'बाक़ी'], Overdue: ['मुदत संपली', 'समय निकल गया'], Approved: ['मंजूर', 'मंज़ूर'], Declined: ['नाकारले', 'अस्वीकृत'], Requested: ['मागणी केली', 'माँगा गया'], Ordered: ['ऑर्डर दिली', 'ऑर्डर किया'], Received: ['मिळाले', 'मिल गया'],
  // Sync
  'Saved on this phone. It will send when you have signal.': ['फोनमध्ये जतन झाले. नेटवर्क आल्यावर आपोआप जाईल.', 'फ़ोन में सेव हो गया। नेटवर्क आते ही भेज दिया जाएगा।'], Sent: ['पाठवले', 'भेज दिया'], 'All sent': ['सर्व पाठवले', 'सब भेज दिया'], 'No signal': ['नेटवर्क नाही', 'नेटवर्क नहीं'], waiting: ['बाकी', 'बाक़ी'], 'Waiting to send': ['पाठवायचे बाकी', 'भेजना बाक़ी'], 'Send now': ['आता पाठवा', 'अभी भेजें'],
  // Client
  'Your home': ['तुमचे घर', 'आपका घर'], complete: ['पूर्ण', 'पूरा'], 'Happening now': ['सध्या सुरू', 'अभी चल रहा है'], 'Expected finish': ['अपेक्षित पूर्णता', 'पूरा होने की तारीख'], 'Latest from the site': ['साइटवरील नवीन माहिती', 'साइट से ताज़ा जानकारी'], 'Your decision is needed': ['तुमचा निर्णय हवा आहे', 'आपका फ़ैसला चाहिए'],
  Approve: ['मंजूर करा', 'मंज़ूर करें'], Decline: ['नको', 'मना करें'], 'Ask for a change': ['बदल सुचवा', 'बदलाव माँगें'], 'Paid so far': ['आतापर्यंत दिले', 'अब तक दिया'], 'Still to pay': ['द्यायचे बाकी', 'देना बाक़ी'], 'Adds to cost': ['खर्च वाढेल', 'ख़र्च बढ़ेगा'], 'Reduces cost': ['खर्च कमी होईल', 'ख़र्च घटेगा'], 'No change in cost': ['खर्चात बदल नाही', 'ख़र्च में बदलाव नहीं'],
  'Write a message': ['संदेश लिहा', 'संदेश लिखें'], Finished: ['पूर्ण झाले', 'पूरा हुआ'], 'Not started': ['सुरू नाही', 'शुरू नहीं'], 'Every stage': ['सर्व टप्पे', 'सभी चरण'], due: ['बाकी', 'बाक़ी'], Due: ['मुदत', 'अंतिम तारीख'], 'Decisions and changes': ['निर्णय आणि बदल', 'फ़ैसले और बदलाव'],
  // Stages
  'Site preparation': ['जागेची तयारी', 'जगह की तैयारी'], Excavation: ['खोदकाम', 'खुदाई'], Foundation: ['पाया', 'नींव'], Plinth: ['जोते', 'प्लिंथ'], Structure: ['सांगाडा', 'ढाँचा'], Brickwork: ['वीटकाम', 'ईंट का काम'], Plumbing: ['नळकाम', 'प्लंबिंग'], Electrical: ['वीजकाम', 'बिजली का काम'], Plastering: ['प्लास्टर', 'प्लास्टर'], Flooring: ['फरशी', 'फ़र्श'], Painting: ['रंगकाम', 'पेंटिंग'], 'Finishing and handover': ['अंतिम काम आणि ताबा', 'फिनिशिंग और सुपुर्दगी'],
}

const read = (list: string) => list.trim().split('\n').map((l) => l.split(' | ') as [string, string, string])
for (const [en, mr, hi] of read(WORDS)) D[en] ??= [mr, hi]

let lang: Lang = (localStorage.getItem('sv.lang') as Lang) || 'en'
setLocale(lang)
document.documentElement.lang = lang
const subs = new Set<() => void>()

export function setLang(l: Lang) {
  lang = l
  localStorage.setItem('sv.lang', l)
  document.documentElement.lang = l
  setLocale(l)
  subs.forEach((s) => s())
}
const pick = (s: string) => (lang === 'en' ? s : (D[s]?.[lang === 'mr' ? 0 : 1] ?? s))
/** t('Only {0} is due', '₹500'). Whole sentences, because Marathi and Hindi put the words in another order. */
export const t = (s: string, ...v: unknown[]) => (v.length ? pick(s).replace(/\{(\d)\}/g, (_, i) => String(v[i] ?? '')) : pick(s))
/** The same, when a value has its own styling. */
export const rich = (s: string, ...v: ReactNode[]): ReactNode[] => pick(s).split(/(\{\d\})/).map((x, i) => createElement(Fragment, { key: i }, /^\{\d\}$/.test(x) ? v[+x[1]] : x))

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const value = (s: string) => { const m = /^(\d{1,2}) ([A-Z][a-z]{2})$/.exec(s); return m ? day(`2024-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`) : pick(s).replace(/^([\d.]+) (.+)$/, (_, n, unit) => `${n} ${pick(unit)}`) }
const server = read(SERVER).map(([en, ...to]) => ({ re: new RegExp(`^${en.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '(.+?)')}$`), to }))
/** Alerts and errors arrive from the server as finished English sentences. Unknown ones stay readable English. */
export function say(s: string): string {
  if (lang === 'en' || D[s]) return pick(s)
  for (const { re, to } of server) {
    const m = re.exec(s)
    if (m) return to[lang === 'mr' ? 0 : 1].replace(/\{(\d)\}/g, (_, i) => value(m[+i + 1]))
  }
  return s
}
export const speechLang = () => ({ en: 'en-IN', mr: 'mr-IN', hi: 'hi-IN' })[lang]

export function useLang() {
  return useSyncExternalStore((s) => { subs.add(s); return () => { subs.delete(s) } }, () => lang)
}
export const useT = () => { useLang(); return t }
