import React, { useEffect, useMemo, useRef, useState } from "react";
import Admin from "./Admin.jsx";
import NewChat from "./NewChat.jsx";
import CallOverlay from "./CallOverlay.jsx";
import GroupCallOverlay from "./GroupCallOverlay.jsx";
import FileCard, { isMojibakeName, LinkPreviewCard, formatDuration } from "../FileCard.jsx";
import { cropSquareFile } from "../cropAvatar.js";
import { displayName, initialOf, isBrokenName, avatarColor } from "../names.js";
import UserAvatar from "../UserAvatar.jsx";
import ProfileModal from "./ProfileModal.jsx";
import { apiUrl, directApiUrl, uploadUrl, fileApiUrl, isSpaHtmlResponse } from "../apiBase.js";
import { apiFetch, wakeApi } from "../apiFetch.js";
import { prefetchUsers } from "../usersCache.js";
import { subscribePush, unsubscribePush } from "../pushClient.js";
import { saveBlob, saveResultFlash, mapDownloadError } from "../saveFile.js";
import { compressFilesForUpload } from "../compressImage.js";
import { handleComposerPaste } from "../clipboardImages.js";

function Icon({ d, size = 22, className = "nav-icon" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path fill="currentColor" d={d} />
    </svg>
  );
}

const ICONS = {
  chats: "M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v9a2.5 2.5 0 0 1-2.5 2.5H9l-4 3.2V5.5Z",
  calls: "M6.6 3.8c.5-.5 1.4-.5 1.9 0l1.7 1.7c.5.5.5 1.3.1 1.8L9 8.8a12 12 0 0 0 6.2 6.2l1.5-1.3c.5-.4 1.3-.4 1.8.1l1.7 1.7c.5.5.5 1.4 0 1.9l-1.2 1.2c-.6.6-1.5.8-2.3.5C12.2 17.8 6.2 11.8 5 7.3c-.3-.8-.1-1.7.5-2.3L6.6 3.8Z",
  files: "M6 3h7l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 1.5V9h4.5",
  settings: "M11 3h2l.4 2.2a7 7 0 0 1 1.7.7L17 4.8l1.4 1.4-1.1 1.9c.3.5.5 1.1.7 1.7L20.2 11v2l-2.2.4a7 7 0 0 1-.7 1.7l1.1 1.9L17 18.4l-1.9-1.1a7 7 0 0 1-1.7.7L13 20.2h-2l-.4-2.2a7 7 0 0 1-1.7-.7L7 18.4 5.6 17l1.1-1.9a7 7 0 0 1-.7-1.7L3.8 13v-2l2.2-.4c.2-.6.4-1.2.7-1.7L5.6 7 7 5.6l1.9 1.1a7 7 0 0 1 1.7-.7Zm1 6.5A2.5 2.5 0 1 0 12 14a2.5 2.5 0 0 0 0-4.5Z",
  admin: "M12 3 4 6.5V11c0 4.5 3.2 8.4 8 9.5 4.8-1.1 8-5 8-9.5V6.5L12 3Zm0 6.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z",
  menu: "M4 7h16v2H4V7Zm0 4h16v2H4v-2Zm0 4h16v2H4v-2Z",
  search: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Zm7.2 10.1 3.1 3.1-1.4 1.4-3.1-3.1 1.4-1.4Z",
  video: "M4 7.5A2.5 2.5 0 0 1 6.5 5h7A2.5 2.5 0 0 1 16 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 4 16.5v-9Zm13.2 1.2 3.3-2.2a1 1 0 0 1 1.5.8v9.4a1 1 0 0 1-1.5.8l-3.3-2.2V8.7Z",
  more: "M12 7a1.75 1.75 0 1 1 0-3.5A1.75 1.75 0 0 1 12 7Zm0 6.75a1.75 1.75 0 1 1 0-3.5 1.75 1.75 0 0 1 0 3.5ZM12 20.5a1.75 1.75 0 1 1 0-3.5 1.75 1.75 0 0 1 0 3.5Z",
  attach: "M16.5 6.5v9.2a4.5 4.5 0 1 1-9 0V6.8a3 3 0 0 1 6 0v8.4a1.5 1.5 0 1 1-3 0V7.5h1.8v7.7a3.3 3.3 0 1 0 6.6 0V6.8a4.8 4.8 0 1 0-9.6 0v8.9a6.3 6.3 0 1 0 12.6 0V6.5H16.5Z",
  send: "M3.4 11.2 20.2 3.4a1 1 0 0 1 1.4 1.1L18 20.2a1 1 0 0 1-1.8.3l-4.1-6.3-6.3-1.2a1 1 0 0 1-.4-1.8Zm3.7.4 4.2.8 2.7 4.2 2.5-11.4-9.4 6.4Z",
  back: "M14.7 5.3 8 12l6.7 6.7 1.4-1.4L10.8 12l5.3-5.3-1.4-1.4Z",
  emoji: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-3.2 7.2a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Zm6.4 0a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4ZM12 17.2c-2.2 0-4-1.2-4.6-2.8h9.2c-.6 1.6-2.4 2.8-4.6 2.8Z",
  close: "M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6 6.4 5Z",
  mic: "M12 3a3 3 0 0 1 3 3v6a3 3 0 1 1-6 0V6a3 3 0 0 1 3-3Zm-7 8h1.8a5.2 5.2 0 0 0 10.4 0H19a7 7 0 0 1-6 6.7V21h-2v-3.3A7 7 0 0 1 5 11Z",
  photo: "M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11ZM8 9.2A1.3 1.3 0 1 0 8 6.6 1.3 1.3 0 0 0 8 9.2Zm-1.5 8.3 3.4-4.2a1 1 0 0 1 1.5-.05L13 15l2.2-2.6a1 1 0 0 1 1.55.05L19 16.5v1a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5v-.5Z",
  fileDoc: "M7 3h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 1.5V9h4.5",
  pin: "M16 3.2 14.5 9H19l-7 11.5V14H9.5L11 3.2H16Z",
  muteChat: "M5.5 4.1 4.1 5.5 8.6 10H5v4h3.5L14 19.5V13.9l4.5 4.5 1.4-1.4L5.5 4.1ZM14 4.5v5.7l2.8 2.8.2-.5L19 10h-5V4.5Z",
  bookmark: "M6 3.5A1.5 1.5 0 0 1 7.5 2h9A1.5 1.5 0 0 1 18 3.5V21l-6-3.6L6 21V3.5Z"
};

const QUICK_REACT = ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥"];

const EMOJI_LIST = [
  "😀", "😁", "😂", "🤣", "😃", "😄", "😅", "😆", "😉", "😊",
  "😋", "😎", "😍", "😘", "🥰", "😗", "😙", "😚", "🙂", "🤗",
  "🤩", "🤔", "🤨", "😐", "😑", "😶", "🙄", "😏", "😣", "😥",
  "😮", "🤐", "😯", "😪", "😫", "🥱", "😴", "😌", "😛", "😜",
  "😝", "🤤", "😒", "😓", "😔", "😕", "🙃", "🤑", "😲", "☹️",
  "🙁", "😖", "😞", "😟", "😤", "😢", "😭", "😦", "😧", "😨",
  "😩", "🤯", "😬", "😰", "😱", "🥵", "🥶", "😳", "🤪", "😵",
  "👍", "👎", "👏", "🙌", "👐", "🤝", "🙏", "✌️", "🤞", "🤟",
  "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "💔", "❣️",
  "💕", "💞", "💓", "💗", "💖", "💘", "💝", "🔥", "⭐", "✨",
  "🎉", "🎊", "✅", "❌", "💯", "💢", "💥", "💫"
];

function formatTime(ts, locale) {
  if (!ts) return "";
  const raw = String(ts).trim();
  const iso = raw.includes("T") ? raw : raw.replace(" ", "T");
  const d = new Date(/Z$|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return raw.slice(11, 16);
  return d.toLocaleTimeString(locale === "fa" ? "fa-IR" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

function isSavedConv(c) {
  return !!(c && (c.type === "saved" || c.is_saved));
}

function convTitle(c, t) {
  if (isSavedConv(c)) return t.savedMessages || "Saved Messages";
  if (c?.type === "dm") return displayName(c.peer || { name: c.title }, t);
  if (c?.title && !isBrokenName(c.title)) return c.title;
  return t.pilotGroup;
}

function convAvatarId(c) {
  if (isSavedConv(c)) return "saved";
  if (c?.type === "dm") return c.peer?.id || c.id;
  return c?.id;
}

function snippetOf(m) {
  if (!m) return "";
  if (m.deleted) return "";
  if (m.body) return String(m.body).slice(0, 120);
  if (m.file_name) return m.file_name;
  return "";
}


function formatRecTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function renderMessageBody(text, query, mentionNames) {
  const raw = String(text || "");
  if (!raw) return null;
  const names = (mentionNames || []).filter(Boolean).sort((a, b) => b.length - a.length);
  const urlRe = /(https?:\/\/[^\s<>"')\]]+)/gi;
  const parts = [];
  let key = 0;
  let i = 0;
  while (i < raw.length) {
    let nextUrl = -1;
    let urlMatch = null;
    urlRe.lastIndex = i;
    const um = urlRe.exec(raw);
    if (um && um.index >= i) { nextUrl = um.index; urlMatch = um[0].replace(/[.,;:!?]+$/g, ""); }
    let nextMention = -1;
    let mentionLen = 0;
    let mentionText = "";
    for (const name of names) {
      const token = `@${name}`;
      const at = raw.toLowerCase().indexOf(token.toLowerCase(), i);
      if (at >= i && (nextMention < 0 || at < nextMention)) {
        nextMention = at;
        mentionLen = token.length;
        mentionText = raw.slice(at, at + token.length);
      }
    }
    let nextQ = -1;
    let qLen = 0;
    const q = String(query || "").trim();
    if (q) {
      const at = raw.toLowerCase().indexOf(q.toLowerCase(), i);
      if (at >= 0) { nextQ = at; qLen = q.length; }
    }
    const candidates = [];
    if (nextUrl >= 0) candidates.push({ at: nextUrl, type: "url", len: urlMatch.length, text: urlMatch });
    if (nextMention >= 0) candidates.push({ at: nextMention, type: "mention", len: mentionLen, text: mentionText });
    if (nextQ >= 0) candidates.push({ at: nextQ, type: "mark", len: qLen, text: raw.slice(nextQ, nextQ + qLen) });
    if (!candidates.length) {
      parts.push(raw.slice(i));
      break;
    }
    candidates.sort((a, b) => a.at - b.at || b.len - a.len);
    const hit = candidates[0];
    if (hit.at > i) parts.push(raw.slice(i, hit.at));
    if (hit.type === "url") {
      parts.push(<a key={key++} className="msg-link" href={hit.text} target="_blank" rel="noopener noreferrer">{hit.text}</a>);
    } else if (hit.type === "mention") {
      parts.push(<span key={key++} className="mention">{hit.text}</span>);
    } else {
      parts.push(<mark key={key++} className="msg-mark">{hit.text}</mark>);
    }
    i = hit.at + hit.len;
  }
  return parts;
}


function highlightText(text, query) {
  const raw = String(text || "");
  const q = String(query || "").trim();
  if (!q) return raw;
  const lower = raw.toLowerCase();
  const ql = q.toLowerCase();
  const parts = [];
  let i = 0;
  let key = 0;
  while (i < raw.length) {
    const at = lower.indexOf(ql, i);
    if (at < 0) {
      parts.push(raw.slice(i));
      break;
    }
    if (at > i) parts.push(raw.slice(i, at));
    parts.push(<mark key={key++} className="msg-mark">{raw.slice(at, at + q.length)}</mark>);
    i = at + q.length;
  }
  return parts;
}

function formatBytesLocal(n) {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCallDur(sec) {
  const n = Math.max(0, Number(sec) || 0);
  const m = Math.floor(n / 60);
  const s = n % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const MSG_CACHE_KEY = "cpgchat-msgs-v1";
const ACTIVE_CONV_KEY = "cpgchat-active-conv";

function readMsgCache(cid) {
  try {
    const all = JSON.parse(localStorage.getItem(MSG_CACHE_KEY) || "{}");
    const rows = all[String(cid)];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

function writeMsgCache(cid, rows) {
  if (!cid) return;
  try {
    const all = JSON.parse(localStorage.getItem(MSG_CACHE_KEY) || "{}");
    all[String(cid)] = (Array.isArray(rows) ? rows : [])
      .filter((m) => m && !m.pending && m.id != null && !String(m.id).startsWith("tmp-"))
      .slice(-120);
    const keys = Object.keys(all);
    if (keys.length > 12) {
      for (const k of keys.slice(0, keys.length - 12)) delete all[k];
    }
    localStorage.setItem(MSG_CACHE_KEY, JSON.stringify(all));
  } catch { /* quota */ }
}

function savedActiveId() {
  try {
    const n = Number(sessionStorage.getItem(ACTIVE_CONV_KEY));
    return n > 0 ? n : null;
  } catch {
    return null;
  }
}

export default function Shell({ t, locale, setLocale, user, token, socket, onLogout, onUserUpdate }) {
  const [view, setView] = useState("chats");
  const [convs, setConvs] = useState([]);
  const [active, setActive] = useState(() => savedActiveId());
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [flash, setFlashRaw] = useState("");
  const [flashKind, setFlashKind] = useState("error");
  const flashTimerRef = useRef(null);
  const [onlineIds, setOnlineIds] = useState(() => new Set());
  const [mobileList, setMobileList] = useState(true);
  const [newChat, setNewChat] = useState(false);
  const [profileUserId, setProfileUserId] = useState(null);
  const [profileSeed, setProfileSeed] = useState(null);
  const [leaveId, setLeaveId] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [headerMenu, setHeaderMenu] = useState(false);
  const [call, setCall] = useState(null);
  const [groupCall, setGroupCall] = useState(null);
  const [gcallActive, setGcallActive] = useState({});
  const [iceServers, setIceServers] = useState([{ urls: "stun:stun.l.google.com:19302" }]);
  const [turnReady, setTurnReady] = useState(null);
  const [ctxMenu, setCtxMenu] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [forwardMsg, setForwardMsg] = useState(null);
  const [forwardTargets, setForwardTargets] = useState(() => new Set());
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionStart, setMentionStart] = useState(-1);
  const [chatMembers, setChatMembers] = useState([]);
  const recordSecsRef = useRef(0);
  const recordStartedAtRef = useRef(0);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [uploadQueue, setUploadQueue] = useState([]);
  const uploadAbortRef = useRef(new Map());
  const [editing, setEditing] = useState(null);
  const dropDepthRef = useRef(0);
  const [reactStripId, setReactStripId] = useState(null);
  const [highlightId, setHighlightId] = useState(null);
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [sharedFiles, setSharedFiles] = useState([]);
  const [callLogs, setCallLogs] = useState([]);
  const [desktopNotifs, setDesktopNotifs] = useState(() => {
    try { return localStorage.getItem("cpgchat-desktop-notifs") === "1"; } catch { return false; }
  });
  const [notifPerm, setNotifPerm] = useState(() => (
    typeof Notification !== "undefined" ? Notification.permission : "unsupported"
  ));
  const [notifPrefs, setNotifPrefs] = useState({ messages: "all", calls: 1, sound: 1, preview: 1 });
  const notifPrefsRef = useRef(notifPrefs);
  const [sidebarW, setSidebarW] = useState(() => {
    try {
      const v = Number(localStorage.getItem("cpgchat-sidebar-w"));
      if (v >= 240 && v <= 800) return v;
    } catch { /* */ }
    return null;
  });
  const [profileName, setProfileName] = useState(user?.name || "");
  const [profileUnit, setProfileUnit] = useState(user?.unit || "");
  const [profileMsg, setProfileMsg] = useState("");
  const [profileErr, setProfileErr] = useState("");
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [threadQuery, setThreadQuery] = useState("");
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadMatchIdx, setThreadMatchIdx] = useState(0);
  const [typingMap, setTypingMap] = useState({});
  const avatarFileRef = useRef(null);
  const typingTimerRef = useRef(null);
  const typingStopRef = useRef(null);
  const fileRef = useRef(null);
  const photoRef = useRef(null);
  function isIos() {
    const ua = navigator.userAgent || "";
    return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function preferDirectAttach() {
    if (typeof window === "undefined") return false;
    try {
      if (window.matchMedia("(pointer: coarse)").matches) return true;
      if (window.matchMedia("(max-width: 800px)").matches && "ontouchstart" in window) return true;
    } catch { /* */ }
    return false;
  }
  function openNativePicker(ref) {
    // Android/desktop: sync click in the same user-gesture turn.
    // iOS: prefer native <label htmlFor> only — programmatic click + setState drops the FileList.
    if (isIos()) return;
    try { ref?.current?.click(); } catch { /* */ }
  }

  function clearFlash() {
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    setFlashRaw("");
  }

  /** Transient chat banner. Auto-clears unless ms: 0 (progress). Legacy setFlash(msg) still works. */
  function setFlash(msg, opts) {
    const textMsg = msg == null ? "" : String(msg);
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    if (!textMsg) {
      setFlashRaw("");
      return;
    }
    let kind = "error";
    let ms = 4500;
    if (typeof opts === "string") {
      kind = opts;
      ms = kind === "success" || kind === "info" ? 2500 : 4500;
    } else if (opts && typeof opts === "object") {
      if (opts.kind) kind = opts.kind;
      if (opts.ms != null) ms = Number(opts.ms);
    } else {
      const uploading = t.uploadingFiles || "در حال ارسال";
      const connecting = t.connectingServer || "در حال اتصال";
      const successHints = [
        t.copied, t.fileSaved, t.savedToSaved, t.filesSent, t.profileSaved,
        uploading, connecting
      ].filter(Boolean);
      const infoHints = [t.saveCancelled, t.downloading].filter(Boolean);
      if (infoHints.some((h) => textMsg === h || textMsg.startsWith(h))) {
        kind = "info";
        ms = 2500;
      } else if (successHints.some((h) => textMsg === h || textMsg.startsWith(h))) {
        kind = "success";
      }
      if (textMsg.startsWith(uploading) || textMsg === connecting) {
        ms = 0; // cleared when upload/connect finishes
      } else if (kind === "success" || kind === "info") {
        if (ms === 4500) ms = 2500;
      }
    }
    setFlashKind(kind);
    setFlashRaw(textMsg);
    if (ms > 0) {
      flashTimerRef.current = setTimeout(() => {
        setFlashRaw("");
        flashTimerRef.current = null;
      }, ms);
    }
  }
  const msgsRef = useRef(null);
  const inputRef = useRef(null);
  const callRef = useRef(null);
  const groupCallRef = useRef(null);
  const activeRef = useRef(null);
  const messagesStateRef = useRef([]);
  const softRefreshTimerRef = useRef(null);
  const forwardBusyRef = useRef(false);
  const longPressRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const recordStreamRef = useRef(null);
  const sidebarDragRef = useRef(null);
  const desktopNotifsRef = useRef(desktopNotifs);
  const convsRef = useRef(convs);
  const viewRef = useRef(view);
  callRef.current = call;
  groupCallRef.current = groupCall;
  activeRef.current = active;
  messagesStateRef.current = messages;
  desktopNotifsRef.current = desktopNotifs;
  notifPrefsRef.current = notifPrefs;
  convsRef.current = convs;
  viewRef.current = view;

  useEffect(() => {
    setProfileName(user?.name || "");
    setProfileUnit(user?.unit || "");
  }, [user?.id, user?.name, user?.unit]);

  useEffect(() => {
    if (!token) return;
    fetch(apiUrl("/api/me/notif-prefs"), { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        const next = {
          messages: data.messages === "mentions_only" || data.messages === "off" ? data.messages : "all",
          calls: data.calls ? 1 : 0,
          sound: data.sound ? 1 : 0,
          preview: data.preview ? 1 : 0
        };
        setNotifPrefs(next);
      })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const open = Number(params.get("open"));
      if (open) {
        setView("chats");
        setActive(open);
        setMobileList(false);
      }
      const incomingFrom = Number(params.get("incomingCall"));
      if (incomingFrom) {
        setCall((prev) => prev || {
          role: "callee",
          video: params.get("video") === "1",
          peerId: incomingFrom,
          peerName: "",
          offer: null,
          conversationId: open || null
        });
        // Clean query so refresh does not re-open the ring UI
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete("incomingCall");
          url.searchParams.delete("video");
          window.history.replaceState({}, "", url.pathname + (url.searchParams.toString() ? `?${url.searchParams}` : "") + url.hash);
        } catch { /* */ }
      }
    } catch { /* */ }
  }, []);

  useEffect(() => {
    if (typeof Notification === "undefined") {
      setNotifPerm("unsupported");
      return;
    }
    setNotifPerm(Notification.permission);
    if (Notification.permission === "default") {
      Notification.requestPermission().then((perm) => {
        setNotifPerm(perm);
        if (perm === "granted") {
          setDesktopNotifs(true);
          try { localStorage.setItem("cpgchat-desktop-notifs", "1"); } catch { /* */ }
          try { subscribePush(token); } catch { /* */ }
        }
      }).catch(() => {});
    } else if (Notification.permission === "granted" && desktopNotifsRef.current) {
      setDesktopNotifs(true);
      try { subscribePush(token); } catch { /* */ }
    }
  }, [user.id, token]);

  useEffect(() => {
    const n = (convs || []).reduce((sum, c) => sum + Number(c.unread_count || 0), 0);
    document.title = n > 0 ? `(${n}) CPGChat` : "CPGChat";
    try {
      if (n > 0) navigator.setAppBadge?.(n);
      else navigator.clearAppBadge?.();
    } catch { /* */ }
  }, [convs]);

  useEffect(() => {
    function onVis() {
      if (document.visibilityState === "visible") {
        try { navigator.clearAppBadge?.(); } catch { /* */ }
      }
      if (!windowFocused() || !isViewingConv(activeRef.current)) return;
      const cid = Number(activeRef.current);
      if (!cid) return;
      const list = convsRef.current || [];
      const conv = list.find((c) => sameConvId(c.id, cid));
      if (Number(conv?.unread_count || 0) > 0) markRead(cid);
    }
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [token]);

  useEffect(() => {
    setMentionOpen(false);
    setChatMembers([]);
    if (!active || !token) return undefined;
    let dead = false;
    fetch(apiUrl(`/api/conversations/${active}/members`), { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => { if (!dead) setChatMembers(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (!dead) setChatMembers([]); });
    return () => { dead = true; };
  }, [active, token]);

  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" };
  const isAdmin = user.role === "admin";
  const meName = displayName(user, t, user.email);

  function sortConvs(list) {
    return [...list].sort((a, b) => {
      const sa = isSavedConv(a) ? 1 : 0;
      const sb = isSavedConv(b) ? 1 : 0;
      if (sb !== sa) return sb - sa;
      const pin = (Number(b.pinned) ? 1 : 0) - (Number(a.pinned) ? 1 : 0);
      if (pin) return pin;
      return String(b.last_at || "").localeCompare(String(a.last_at || "")) || Number(b.id) - Number(a.id);
    });
  }

  function sameConvId(a, b) {
    return Number(a) === Number(b);
  }

  function windowFocused() {
    if (typeof document === "undefined") return false;
    return !document.hidden && (typeof document.hasFocus !== "function" || document.hasFocus());
  }

  function isViewingConv(cid) {
    return sameConvId(cid, activeRef.current) && viewRef.current === "chats";
  }

  function upsertConv(conv) {
    if (!conv?.id) return;
    conv = { ...conv, id: Number(conv.id) };
    setConvs((list) => {
      const rest = list.filter((c) => !sameConvId(c.id, conv.id));
      const prev = list.find((c) => sameConvId(c.id, conv.id));
      const viewing = isViewingConv(conv.id) && windowFocused();
      const unread = viewing
        ? 0
        : Math.max(Number(conv.unread_count || 0), Number(prev?.unread_count || 0));
      return sortConvs([{ ...prev, ...conv, unread_count: unread }, ...rest]);
    });
  }

  async function loadConvs(preferId) {
    const res = await apiFetch("/api/conversations", { headers });
    const rows = await res.json();
    const list = Array.isArray(rows) ? rows : [];
    setConvs(list);
    setActive((prev) => {
      const want = preferId ?? prev;
      if (want != null && want !== "" && list.some((c) => Number(c.id) === Number(want))) return Number(want);
      return list[0]?.id != null ? Number(list[0].id) : null;
    });
    return list;
  }

  function markReadLocal(cid) {
    setConvs((list) => list.map((c) => (c.id === cid ? { ...c, unread_count: 0 } : c)));
  }

  async function markRead(cid, lastId) {
    if (!cid) return;
    markReadLocal(cid);
    try {
      await fetch(apiUrl(`/api/conversations/${cid}/read`), {
        method: "POST",
        headers,
        body: JSON.stringify(lastId ? { last_read_message_id: lastId } : {})
      });
    } catch { /* ignore */ }
  }

  async function markMessagePlayed(cid, messageId) {
    if (!cid || !messageId) return;
    markReadLocal(cid);
    try {
      await fetch(apiUrl(`/api/conversations/${cid}/messages/${messageId}/read`), {
        method: "POST",
        headers,
        body: "{}"
      });
    } catch { /* ignore */ }
  }

  function applyPeerRead(conversationId, lastReadMessageId, readerId) {
    if (Number(readerId) === Number(user.id)) return;
    const last = Number(lastReadMessageId || 0);
    setConvs((list) => list.map((c) => (
      Number(c.id) === Number(conversationId)
        ? { ...c, peer_last_read_message_id: Math.max(Number(c.peer_last_read_message_id || 0), last) }
        : c
    )));
    if (Number(conversationId) !== Number(activeRef.current)) return;
    setMessages((list) => list.map((m) => {
      if (Number(m.sender_id) !== Number(user.id)) return m;
      if (Number(m.id) <= last) return { ...m, read: true };
      return m;
    }));
  }

  function messageIsRead(m) {
    if (m?.read) return true;
    const conv = convs.find((c) => Number(c.id) === Number(active));
    const peerLast = Number(conv?.peer_last_read_message_id || 0);
    return peerLast >= Number(m?.id || 0);
  }

  function playNotifBeep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = 880;
      g.gain.value = 0.04;
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      setTimeout(() => {
        try { o.stop(); ctx.close(); } catch { /* */ }
      }, 120);
    } catch { /* */ }
  }

  function showDesktopNotification(conversationId, message, kind = "message") {
    if (!desktopNotifsRef.current) return;
    if (typeof Notification === "undefined") return;
    if (Notification.permission !== "granted") return;
    const prefs = notifPrefsRef.current || { messages: "all", calls: 1, sound: 1, preview: 1 };
    if (kind === "call") {
      if (!prefs.calls) return;
    } else if (prefs.messages === "off") return;
    if (isViewingConv(conversationId) && windowFocused()) return;
    const conv = (convsRef.current || []).find((c) => sameConvId(c.id, conversationId));
    const mentioned = Array.isArray(message?.mentions)
      && message.mentions.map(Number).includes(Number(user.id));
    if (conv && Number(conv.muted) && !mentioned) return;
    if (kind !== "call" && prefs.messages === "mentions_only" && !mentioned) return;
    const senderName = message?.sender_name || conv?.peer?.name || conv?.title || t.user || "CPGChat";
    const isFile = !!(message?.file_id || (message?.file_name && !message?.body));
    let body = message?.deleted
      ? ""
      : (isFile ? (t.notifFile || "یک فایل") : (message?.body || "…"));
    if (!prefs.preview) body = t.notifHiddenPreview || "New message";
    const notifTitle = mentioned
      ? `${senderName} ${t.mentionedYou || "mentioned you"}`
      : senderName;
    const tag = `cpgchat-${Number(conversationId)}-${Number(message?.sender_id || 0)}`;
    const payload = {
      title: notifTitle,
      body: String(body).slice(0, 140),
      tag,
      conversationId: Number(conversationId)
    };
    if (prefs.sound) playNotifBeep();
    try {
      if (document.hidden && navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: "notify", ...payload });
        return;
      }
      const n = new Notification(payload.title, {
        body: payload.body,
        tag: payload.tag,
        renotify: true,
        data: { conversationId: payload.conversationId }
      });
      n.onclick = () => {
        try { window.focus(); } catch { /* */ }
        openConversationFromNotif(payload.conversationId);
        n.close();
      };
    } catch { /* ignore */ }
  }

  function openConversationFromNotif(cid) {
    const id = Number(cid);
    if (!id) return;
    setView("chats");
    setActive(id);
    setMobileList(false);
    markRead(id);
  }

  async function enableDesktopNotifs() {
    if (typeof Notification === "undefined") {
      setNotifPerm("unsupported");
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm === "granted") {
        setDesktopNotifs(true);
        try { localStorage.setItem("cpgchat-desktop-notifs", "1"); } catch { /* */ }
        try { await subscribePush(token); } catch { /* */ }
      } else {
        setDesktopNotifs(false);
        try { localStorage.setItem("cpgchat-desktop-notifs", "0"); } catch { /* */ }
      }
    } catch {
      setNotifPerm(typeof Notification !== "undefined" ? Notification.permission : "unsupported");
    }
  }

  function setDesktopNotifsPref(on) {
    if (on) {
      enableDesktopNotifs();
      return;
    }
    setDesktopNotifs(false);
    try { localStorage.setItem("cpgchat-desktop-notifs", "0"); } catch { /* */ }
    try { unsubscribePush(token); } catch { /* */ }
  }


  async function saveNotifPrefs(patch) {
    const prev = notifPrefs;
    const next = { ...prev, ...patch };
    setNotifPrefs(next);
    try {
      const res = await fetch(apiUrl("/api/me/notif-prefs"), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(next)
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setNotifPrefs({
          messages: data.messages === "mentions_only" || data.messages === "off" ? data.messages : "all",
          calls: data.calls ? 1 : 0,
          sound: data.sound ? 1 : 0,
          preview: data.preview ? 1 : 0
        });
      } else {
        setNotifPrefs(prev);
      }
    } catch {
      setNotifPrefs(prev);
    }
  }

  function sendTestNotification() {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    try {
      const n = new Notification(t.notifTestTitle || "CPGChat", {
        body: t.notifTestBody || "Desktop notifications are working."
      });
      n.onclick = () => { try { window.focus(); } catch { /* */ } n.close(); };
    } catch { /* */ }
  }

  useEffect(() => {
    if (!isAdmin && view === "admin") setView("chats");
  }, [isAdmin, view]);

  // ——— Back navigation: Android hardware/gesture back, iOS/browser swipe-back, Escape ———
  // While any "deeper" layer is open (settings/files/calls/admin panel, an open chat on a
  // phone, the drawer, a modal) we own exactly one extra history entry. A back gesture pops
  // it and we close the top layer instead of letting the PWA exit.
  const [isNarrow, setIsNarrow] = useState(() => {
    try { return window.matchMedia("(max-width: 767px)").matches; } catch { return false; }
  });
  useEffect(() => {
    let mq;
    try { mq = window.matchMedia("(max-width: 767px)"); } catch { return undefined; }
    const onChange = () => setIsNarrow(mq.matches);
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", onChange);
      else if (mq.removeListener) mq.removeListener(onChange);
    };
  }, []);

  const layerOpen = !!(profileUserId || newChat || forwardMsg || menuOpen || headerMenu || ctxMenu);
  const wantsBackEntry = view !== "chats" || (isNarrow && !mobileList) || layerOpen;
  const histOwnedRef = useRef(false);
  const histSkipPopRef = useRef(false);
  const histSkipTimerRef = useRef(0);
  const [histTick, setHistTick] = useState(0);
  const backStepRef = useRef(() => false);

  /** Leave settings/files/calls/admin and return to the chat list (desktop keeps the open chat). */
  function backToChats() {
    setView("chats");
    setMenuOpen(false);
    setHeaderMenu(false);
    setMobileList(true);
  }

  backStepRef.current = () => {
    if (ctxMenu) { setCtxMenu(null); return true; }
    if (headerMenu) { setHeaderMenu(false); return true; }
    if (forwardMsg) { setForwardMsg(null); setForwardTargets(new Set()); return true; }
    if (profileUserId) { setProfileUserId(null); setProfileSeed(null); return true; }
    if (newChat) { setNewChat(false); return true; }
    if (menuOpen) { setMenuOpen(false); return true; }
    if (view !== "chats") { backToChats(); return true; }
    if (!mobileList) { setMobileList(true); return true; }
    return false;
  };

  useEffect(() => {
    if (histSkipPopRef.current) return; // our own history.back() is still in flight
    if (wantsBackEntry && !histOwnedRef.current) {
      try {
        const st = window.history.state && typeof window.history.state === "object" ? window.history.state : {};
        window.history.pushState({ ...st, cpgBack: true }, "");
        histOwnedRef.current = true;
      } catch { /* history unavailable */ }
    } else if (!wantsBackEntry && histOwnedRef.current) {
      // Layer closed from the UI (back button, tap): drop our entry so the next
      // hardware back behaves normally.
      histOwnedRef.current = false;
      histSkipPopRef.current = true;
      clearTimeout(histSkipTimerRef.current);
      histSkipTimerRef.current = window.setTimeout(() => {
        if (histSkipPopRef.current) {
          histSkipPopRef.current = false;
          setHistTick((n) => n + 1);
        }
      }, 1200);
      try { window.history.back(); } catch { histSkipPopRef.current = false; }
    }
  }, [wantsBackEntry, histTick]);

  useEffect(() => {
    function onPop() {
      if (histSkipPopRef.current) {
        histSkipPopRef.current = false;
        clearTimeout(histSkipTimerRef.current);
        setHistTick((n) => n + 1);
        return;
      }
      if (!histOwnedRef.current) return;
      histOwnedRef.current = false;
      try { backStepRef.current?.(); } catch { /* */ }
      setHistTick((n) => n + 1); // re-push if a deeper layer is still open
    }
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      clearTimeout(histSkipTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (view === "chats") return undefined;
    function onKey(e) {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      if (profileUserId || newChat || forwardMsg || ctxMenu || headerMenu) return; // they close themselves
      if (menuOpen) { setMenuOpen(false); return; }
      const el = document.activeElement;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { el.blur(); return; }
      backToChats();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, profileUserId, newChat, forwardMsg, ctxMenu, headerMenu, menuOpen]);

  useEffect(() => {
    function closeFloatingUi(e) {
      const tEl = e.target;
      if (tEl?.closest?.(".msg-react-strip, .msg-react-trigger, .attach-menu, .composer-wrap, .emoji-panel, .msg-ctx-menu, .header-menu-pop, .call-btns")) return;
      setReactStripId(null);
      setAttachMenuOpen(false);
      setHeaderMenu(false);
    }
    document.addEventListener("click", closeFloatingUi);
    return () => document.removeEventListener("click", closeFloatingUi);
  }, []);

  useEffect(() => {
    wakeApi().catch(() => {});
    // Prefetch colleagues so New Chat modal opens instantly
    prefetchUsers(token).catch(() => {});
    setFlash(t.connectingServer || "در حال اتصال به سرور…");
    loadConvs()
      .then(() => setFlash(""))
      .catch(() => setFlash(t.serverDown));
    apiFetch("/api/call/ice", { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.iceServers?.length) setIceServers(data.iceServers);
        setTurnReady(data ? !!data.turn : false);
      })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    if (view === "files") loadSharedFiles();
    if (view === "calls") loadCallLogs();
  }, [view, token]);

  useEffect(() => {
    setReplyTo(null);
    setEditing(null);
    setEmojiOpen(false);
    setAttachMenuOpen(false);
    setReactStripId(null);
    setCtxMenu(null);
    setForwardMsg(null);
    setForwardTargets(new Set());
    setThreadQuery("");
    setThreadSearchOpen(false);
    setThreadMatchIdx(0);
    if (!active) {
      setMessages([]);
      return undefined;
    }
    try { sessionStorage.setItem(ACTIVE_CONV_KEY, String(active)); } catch { /* */ }
    const cached = readMsgCache(active);
    if (cached.length) setMessages(cached);
    let cancelled = false;
    apiFetch(`/api/conversations/${active}/messages`, { headers })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const rows = await r.json();
        if (!Array.isArray(rows)) throw new Error("bad messages");
        if (cancelled) return;
        setMessages((prev) => {
          const pending = prev.filter((m) => m.pending);
          const ids = new Set(rows.map((x) => Number(x.id)));
          return [...rows, ...pending.filter((p) => !ids.has(Number(p.id)))];
        });
        writeMsgCache(active, rows);
        const lastId = rows.length ? rows[rows.length - 1].id : null;
        markRead(active, lastId);
      })
      .catch(() => {
        if (!cancelled && !cached.length) setFlash(t.serverDown);
      });
    return () => { cancelled = true; };
  }, [active, token]);

  useEffect(() => {
    if (!socket) return;
    const syncLive = () => {
      try { socket.emit("presence:request"); } catch { /* ignore */ }
      loadConvs(activeRef.current).catch(() => {});
    };
    socket.on("connect", syncLive);
    socket.on("reconnect", syncLive);
    if (socket.connected) syncLive();
    const onSnap = ({ userIds }) => setOnlineIds(new Set((userIds || []).map(Number)));
    const onPresence = ({ userId, online }) => {
      setOnlineIds((prev) => {
        const next = new Set(prev);
        if (online) next.add(Number(userId));
        else next.delete(Number(userId));
        return next;
      });
    };
    const onMsg = ({ conversationId, message, unread_count: serverUnread, conversation }) => {
      const cid = Number(conversationId);
      const viewing = isViewingConv(cid);
      const focused = windowFocused();
      const fromOther = Number(message?.sender_id) !== Number(user.id);
      const clearUnread = viewing && focused;
      if (viewing) {
        setMessages((m) => {
          if (m.some((row) => Number(row.id) === Number(message.id))) return m;
          const next = [...m.filter((row) => !row.pending || Number(row.sender_id) !== Number(message.sender_id) || row.body !== message.body), message];
          writeMsgCache(cid, next);
          return next;
        });
        if (fromOther && focused) markRead(cid, message.id);
        else if (!fromOther) markReadLocal(cid);
      }
      if (fromOther && !clearUnread) {
        showDesktopNotification(cid, message);
      }
      setConvs((list) => {
        const idx = list.findIndex((c) => sameConvId(c.id, cid));
        const preview = message?.body || (message?.file_id || message?.file_name ? (t.notifFile || "یک فایل") : "") || null;
        const bump = (c) => {
          const prevUnread = Number(c.unread_count || 0);
          let unread = clearUnread ? 0 : prevUnread;
          if (!clearUnread && fromOther) {
            unread = prevUnread + 1;
            const srv = Number(serverUnread);
            if (Number.isFinite(srv)) unread = Math.max(unread, srv);
          }
          return {
            ...c,
            last_body: preview || c.last_body,
            last_at: message?.created_at || c.last_at,
            unread_count: unread
          };
        };
        if (idx < 0) {
          const base = conversation
            ? { ...conversation, id: cid }
            : { id: cid, last_body: preview, last_at: message?.created_at, unread_count: 0 };
          return sortConvs([bump(base), ...list]);
        }
        return sortConvs(list.map((c) => (sameConvId(c.id, cid) ? bump({ ...c, ...(conversation || {}) }) : c)));
      });
    };
    const onConvRead = ({ conversationId, userId, last_read_message_id }) => {
      applyPeerRead(conversationId, last_read_message_id, userId);
    };
    const onNew = (conv) => upsertConv(conv);
    const softRefreshMessages = (cid) => {
      if (!cid || !isViewingConv(cid)) return;
      if (softRefreshTimerRef.current) clearTimeout(softRefreshTimerRef.current);
      softRefreshTimerRef.current = setTimeout(() => {
        apiFetch(`/api/conversations/${cid}/messages`, { headers: { Authorization: `Bearer ${token}` } })
          .then(async (r) => {
            if (!r.ok) return;
            const rows = await r.json();
            if (!Array.isArray(rows)) return;
            if (!isViewingConv(cid)) return;
            setMessages((prev) => {
              const pending = prev.filter((m) => m.pending);
              const ids = new Set(rows.map((x) => Number(x.id)));
              const next = [...rows, ...pending.filter((p) => !ids.has(Number(p.id)))];
              writeMsgCache(cid, next);
              return next;
            });
          })
          .catch(() => {});
      }, 400);
    };
    const onUpdated = (conv) => {
      upsertConv(conv);
      const cid = Number(conv?.id);
      if (!cid || !isViewingConv(cid)) return;
      const localLast = messagesStateRef.current?.[messagesStateRef.current.length - 1];
      const remoteAt = conv?.last_at;
      // Skip if we already have a message at/after this timestamp (avoids remounting voice blobs mid-fetch).
      if (remoteAt && localLast && String(localLast.created_at || "") >= String(remoteAt)) return;
      if (remoteAt && (!localLast || String(remoteAt) > String(localLast.created_at || ""))) {
        softRefreshMessages(cid);
      }
    };
    const onEdited = ({ conversationId, message }) => {
      if (!message || Number(conversationId) !== Number(activeRef.current)) return;
      setMessages((list) => list.map((m) => (
        Number(m.id) === Number(message.id) ? { ...m, ...message } : m
      )));
    };
    const onDeleted = ({ conversationId, messageId }) => {
      if (Number(conversationId) === Number(activeRef.current)) {
        setMessages((list) => list.map((m) => (
          Number(m.id) === Number(messageId)
            ? { ...m, deleted: 1, body: "", file_id: null, file_name: null, reply_to: null, reactions: [] }
            : m
        )));
      }
      loadConvs(activeRef.current).catch(() => {});
    };
    const onReaction = ({ conversationId, messageId, reactions }) => {
      if (Number(conversationId) !== Number(activeRef.current)) return;
      setMessages((list) => list.map((m) => (
        Number(m.id) === Number(messageId) ? { ...m, reactions: reactions || [] } : m
      )));
    };
    const notifyIncomingCall = (p) => {
      try {
        showDesktopNotification(
          p.conversationId || 0,
          { sender_name: p.name || t.user, body: p.video ? (t.video || "Video call") : (t.voice || "Voice call"), sender_id: p.from },
          "call"
        );
      } catch { /* */ }
    };
    const onRing = (p) => {
      if (groupCallRef.current) {
        socket.emit("call:hangup", { to: p.from, reason: "busy" });
        return;
      }
      if (callRef.current) {
        if (Number(callRef.current.peerId) === Number(p.from)) {
          // Already ringing/in-call with this peer — refresh meta
          setCall((prev) => prev && Number(prev.peerId) === Number(p.from)
            ? { ...prev, video: !!p.video, peerName: p.name || prev.peerName, conversationId: p.conversationId || prev.conversationId }
            : prev);
          return;
        }
        socket.emit("call:hangup", { to: p.from, reason: "busy" });
        return;
      }
      setCall({
        role: "callee",
        video: !!p.video,
        peerId: Number(p.from),
        peerName: p.name || "",
        offer: null,
        conversationId: p.conversationId ? Number(p.conversationId) : null
      });
      notifyIncomingCall(p);
    };
    const onOffer = (p) => {
      if (groupCallRef.current) {
        if (callRef.current && Number(callRef.current.peerId) === Number(p.from)) return;
        socket.emit("call:hangup", { to: p.from, reason: "busy" });
        return;
      }
      if (callRef.current) {
        // Same peer: attach SDP to ringing call, or let CallOverlay handle renegotiate
        if (Number(callRef.current.peerId) === Number(p.from)) {
          setCall((prev) => {
            if (!prev || Number(prev.peerId) !== Number(p.from)) return prev;
            // Renegotiation mid-call: CallOverlay listens to call:offer
            if (prev.role === "caller" || prev.offer) return prev;
            return {
              ...prev,
              video: !!p.video,
              peerName: p.name || prev.peerName,
              offer: p.sdp
            };
          });
          return;
        }
        socket.emit("call:hangup", { to: p.from, reason: "busy" });
        return;
      }
      setCall({
        role: "callee",
        video: !!p.video,
        peerId: Number(p.from),
        peerName: p.name || "",
        offer: p.sdp
      });
      notifyIncomingCall(p);
    };
    const onTyping = ({ conversationId, userId }) => {
      if (Number(userId) === Number(user.id)) return;
      const cid = Number(conversationId);
      const uid = Number(userId);
      setTypingMap((prev) => {
        const cur = { ...(prev[cid] || {}) };
        if (cur[uid]?.timer) clearTimeout(cur[uid].timer);
        const timer = setTimeout(() => {
          setTypingMap((p2) => {
            const next = { ...p2 };
            const room = { ...(next[cid] || {}) };
            delete room[uid];
            if (Object.keys(room).length) next[cid] = room;
            else delete next[cid];
            return next;
          });
        }, 3200);
        cur[uid] = { timer };
        return { ...prev, [cid]: cur };
      });
    };
    const onTypingStop = ({ conversationId, userId }) => {
      const cid = Number(conversationId);
      const uid = Number(userId);
      setTypingMap((prev) => {
        const room = { ...(prev[cid] || {}) };
        if (room[uid]?.timer) clearTimeout(room[uid].timer);
        delete room[uid];
        const next = { ...prev };
        if (Object.keys(room).length) next[cid] = room;
        else delete next[cid];
        return next;
      });
    };
    socket.on("presence:snapshot", onSnap);
    socket.on("presence", onPresence);
    socket.on("message:new", onMsg);
    socket.on("conversation:read", onConvRead);
    socket.on("conversation:new", onNew);
    socket.on("conversation:updated", onUpdated);
    socket.on("message:deleted", onDeleted);
    socket.on("message:edited", onEdited);
    socket.on("message:reaction", onReaction);
    const onGInvite = (p) => {
      const cid = Number(p.conversationId);
      if (!cid) return;
      setGcallActive((prev) => ({ ...prev, [cid]: { video: !!p.video, from: p.from, title: p.title || "" } }));
      if (groupCallRef.current || callRef.current) return;
      setFlash((t.groupCallInvite || "{name} started a group call").replace("{name}", p.name || t.user), { kind: "info", ms: 4000 });
      if (desktopNotifsRef.current && notifPrefsRef.current?.calls !== false && Notification.permission === "granted") {
        try {
          const n = new Notification(t.groupCall || "Group call", {
            body: (t.groupCallInvite || "{name} started a group call").replace("{name}", p.name || ""),
            tag: "gcall-" + cid
          });
          n.onclick = () => {
            window.focus();
            setActive(cid);
            setView("chats");
            setMobileList(false);
          };
        } catch { /* */ }
      }
    };
    const onGJoinedBanner = (p) => {
      const cid = Number(p.conversationId);
      if (!cid) return;
      setGcallActive((prev) => ({ ...prev, [cid]: { video: !!p.video, from: p.id } }));
    };
    const onGLeftBanner = (p) => {
      const cid = Number(p.conversationId);
      if (!cid) return;
      // keep indicator until local leave; server may still have peers
    };
    socket.on("call:ring", onRing);
    socket.on("call:offer", onOffer);
    socket.on("gcall:invite", onGInvite);
    socket.on("gcall:peer-joined", onGJoinedBanner);
    const onGEnded = (p) => {
      const cid = Number(p?.conversationId);
      if (!cid) return;
      setGcallActive((prev) => {
        if (!(cid in prev)) return prev;
        const next = { ...prev };
        delete next[cid];
        return next;
      });
    };
    socket.on("gcall:peer-left", onGLeftBanner);
    socket.on("gcall:ended", onGEnded);
    socket.on("typing", onTyping);
    socket.on("typing:stop", onTypingStop);
    const onSwMessage = (ev) => {
      const data = ev.data || {};
      if (data.type === "open-conversation") {
        openConversationFromNotif(data.conversationId);
      } else if (data.type === "incoming-call") {
        const from = Number(data.from || 0);
        if (from && !callRef.current && !groupCallRef.current) {
          setCall({
            role: "callee",
            video: !!data.video,
            peerId: from,
            peerName: data.name || "",
            offer: null,
            conversationId: data.conversationId ? Number(data.conversationId) : null
          });
        }
        if (data.conversationId) openConversationFromNotif(data.conversationId);
        try { window.focus(); } catch { /* */ }
      }
    };
    navigator.serviceWorker?.addEventListener?.("message", onSwMessage);
    return () => {
      socket.off("connect", syncLive);
      socket.off("reconnect", syncLive);
      socket.off("presence:snapshot", onSnap);
      socket.off("presence", onPresence);
      socket.off("message:new", onMsg);
      socket.off("conversation:read", onConvRead);
      socket.off("conversation:new", onNew);
      socket.off("conversation:updated", onUpdated);
      socket.off("message:deleted", onDeleted);
      socket.off("message:edited", onEdited);
      socket.off("message:reaction", onReaction);
      socket.off("call:ring", onRing);
      socket.off("call:offer", onOffer);
      socket.off("gcall:invite", onGInvite);
      socket.off("gcall:peer-joined", onGJoinedBanner);
      socket.off("gcall:peer-left", onGLeftBanner);
      socket.off("gcall:ended", onGEnded);
      socket.off("typing", onTyping);
      socket.off("typing:stop", onTypingStop);
      navigator.serviceWorker?.removeEventListener?.("message", onSwMessage);
    };
  }, [socket, user.id, token]);

  useEffect(() => {
    const el = msgsRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, active]);

  useEffect(() => {
    if (!ctxMenu && !forwardMsg && !emojiOpen && !headerMenu) return undefined;
    function onKey(e) {
      if (e.key === "Escape") {
        setCtxMenu(null);
        setForwardMsg(null);
        setEmojiOpen(false);
        setHeaderMenu(false);
        setLeaveId(null);
      }
    }
    function onClick() {
      setCtxMenu(null);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onClick);
    };
  }, [ctxMenu, forwardMsg, emojiOpen, headerMenu]);

  function emitTypingStop(cid) {
    if (!socket || !cid) return;
    socket.emit("typing:stop", { conversationId: cid });
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (typingStopRef.current) {
      clearTimeout(typingStopRef.current);
      typingStopRef.current = null;
    }
  }

  function onComposerChange(value) {
    setText(value);
    const el = inputRef.current;
    const caret = el && typeof el.selectionStart === "number" ? el.selectionStart : value.length;
    const before = value.slice(0, caret);
    const m = before.match(/(^|[\s\p{P}])@([^\s@]*)$/u);
    if (m && chatMembers.length) {
      setMentionOpen(true);
      setMentionQuery(m[2] || "");
      setMentionStart(caret - (m[2] || "").length - 1);
      setMentionIndex(0);
    } else {
      setMentionOpen(false);
      setMentionQuery("");
      setMentionStart(-1);
    }
    if (!socket || !active) return;
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      socket.emit("typing", { conversationId: active });
    }, 250);
    if (typingStopRef.current) clearTimeout(typingStopRef.current);
    typingStopRef.current = setTimeout(() => {
      socket.emit("typing:stop", { conversationId: active });
    }, 3000);
  }

  const mentionCandidates = (() => {
    if (!mentionOpen) return [];
    const q = String(mentionQuery || "").toLowerCase();
    return chatMembers
      .filter((u) => Number(u.id) !== Number(user.id))
      .filter((u) => {
        if (!q) return true;
        const name = String(u.name || "").toLowerCase();
        const email = String(u.email || "").toLowerCase();
        return name.includes(q) || email.includes(q);
      })
      .slice(0, 8);
  })();

  function insertMention(member) {
    if (!member) return;
    const name = displayName(member, t, member.email);
    const start = mentionStart >= 0 ? mentionStart : text.length;
    const el = inputRef.current;
    const caret = el && typeof el.selectionStart === "number" ? el.selectionStart : text.length;
    const before = text.slice(0, start);
    const after = text.slice(caret);
    const next = `${before}@${name} ${after}`;
    setText(next);
    setMentionOpen(false);
    setMentionQuery("");
    setMentionStart(-1);
    requestAnimationFrame(() => {
      const pos = before.length + name.length + 2;
      if (inputRef.current) {
        inputRef.current.focus();
        try { inputRef.current.setSelectionRange(pos, pos); } catch { /* */ }
      }
    });
  }

  function onComposerKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey && (!mentionOpen || !mentionCandidates.length)) {
      e.preventDefault();
      send();
      return;
    }
    if (!mentionOpen || !mentionCandidates.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setMentionIndex((i) => (i + 1) % mentionCandidates.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setMentionIndex((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      insertMention(mentionCandidates[mentionIndex] || mentionCandidates[0]);
    } else if (e.key === "Escape") {
      setMentionOpen(false);
    }
  }

  function resizeComposer(el) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
    el.style.overflowY = el.scrollHeight > 140 ? "auto" : "hidden";
  }

  async function saveEdit() {
    const body = text.trim();
    const messageId = editing?.id;
    if (!body || !active || !messageId) return;
    emitTypingStop(active);
    try {
      const res = await apiFetch(`/api/conversations/${active}/messages/${messageId}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ body }),
        timeoutMs: 25000,
        retries: 0
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.error === "already_seen") setFlash(t.alreadySeen || "گیرنده این پیام را دیده است");
        else if (res.status === 403) setFlash(t.forbidden || t.errorGeneric);
        else setFlash(t.errorGeneric);
        return;
      }
      setMessages((list) => list.map((row) => (
        Number(row.id) === Number(messageId) ? { ...row, ...data } : row
      )));
      setText("");
      setEditing(null);
      setEmojiOpen(false);
    } catch {
      setFlash(t.serverDown);
    }
  }

  async function send() {
    if (editing?.id) {
      await saveEdit();
      return;
    }
    const body = text.trim();
    if (!body || !active) return;
    emitTypingStop(active);
    const tempId = `tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const reply = replyTo;
    const optimistic = {
      id: tempId,
      pending: true,
      body,
      sender_id: user.id,
      sender_name: user.name,
      created_at: new Date().toISOString(),
      deleted: 0,
      reactions: [],
      reply_to: reply?.id ? {
        id: reply.id,
        body: String(reply.body || "").slice(0, 140),
        sender_name: reply.sender_name || "",
        deleted: 0
      } : null
    };
    setMessages((m) => [...m, optimistic]);
    setText("");
    setFlash("");
    setEmojiOpen(false);
    setAttachMenuOpen(false);
    setReactStripId(null);
    const payload = { body };
    if (reply?.id) payload.reply_to_id = reply.id;
    setReplyTo(null);
    try {
      const res = await apiFetch(`/api/conversations/${active}/messages`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        timeoutMs: 25000,
        retries: 1
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.id) {
        setMessages((m) => m.filter((row) => row.id !== tempId));
        setText(body);
        setFlash(`${t.errorGeneric}${res.status ? ` (${res.status})` : ""}`);
        return;
      }
      setMessages((m) => {
        const without = m.filter((row) => row.id !== tempId && Number(row.id) !== Number(data.id));
        const next = [...without, data];
        writeMsgCache(active, next);
        return next;
      });
    } catch {
      setMessages((m) => m.filter((row) => row.id !== tempId));
      setText(body);
      setFlash(t.serverDown);
    }
  }

  const FILE_MAX_BYTES = 100 * 1024 * 1024;
  const ALLOWED_FILE_EXT = new Set([
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
    ".zip", ".rar", ".7z",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".heic", ".heif", ".bmp", ".svg",
    ".webm", ".ogg", ".mp3", ".m4a", ".wav", ".aac", ".opus",
    ".mp4", ".mov", ".avi", ".mkv",
    ".txt", ".csv", ".rtf", ".json"
  ]);

  function fileExt(name) {
    const n = String(name || "");
    const i = n.lastIndexOf(".");
    return i >= 0 ? n.slice(i).toLowerCase() : "";
  }

  function rejectReason(file) {
    if (!file) return "type";
    if (file.size > FILE_MAX_BYTES) return "too_large";
    const mime = String(file.type || "").toLowerCase();
    const ext = fileExt(file.name);
    if (mime.startsWith("image/") || mime.startsWith("audio/") || mime.startsWith("video/")) return "";
    if (mime === "public.heic" || mime === "public.heif") return "";
    if (ALLOWED_FILE_EXT.has(ext)) return "";
    if (!mime || mime === "application/octet-stream") return ALLOWED_FILE_EXT.has(ext) ? "" : "type";
    return "type";
  }

  function beginUpload(label) {
    const id = `up-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const ac = new AbortController();
    uploadAbortRef.current.set(id, ac);
    setUploadQueue((q) => [...q, { id, label }]);
    return { id, signal: ac.signal };
  }

  function endUpload(id) {
    uploadAbortRef.current.delete(id);
    setUploadQueue((q) => q.filter((item) => item.id !== id));
  }

  function cancelUpload(id) {
    uploadAbortRef.current.get(id)?.abort();
  }

  async function notifyUploadCancelled(cid, clientUploadId, res) {
    let messageId = null;
    if (res) {
      try {
        const data = await res.clone().json();
        if (data?.id) messageId = Number(data.id);
      } catch { /* response body may be empty after abort */ }
    }
    try {
      await fetch(apiUrl(`/api/conversations/${cid}/uploads/cancel`), {
        method: "POST",
        headers,
        body: JSON.stringify({
          client_upload_id: clientUploadId,
          message_id: messageId || undefined
        })
      });
    } catch { /* server also checks the cancel token */ }
  }

  async function uploadOne(cid, file, filename, fields = {}) {
    const job = beginUpload(filename || file?.name || "file");
    const extra = { ...fields, client_upload_id: job.id };
    try {
      const res = await postForm(`/api/conversations/${cid}/files`, {
        file,
        fieldName: "file",
        filename,
        fields: extra,
        signal: job.signal
      });
      if (job.signal.aborted) {
        await notifyUploadCancelled(cid, job.id, res);
        return "cancelled";
      }
      let data = {};
      try { data = await res.clone().json(); } catch { data = {}; }
      if (!res.ok && (data?.error === "cancelled" || res.status === 400 && data?.error === "cancelled")) {
        return "cancelled";
      }
      await takeSavedMessage(res);
      return "sent";
    } catch (err) {
      if (err?.code === "cancelled" || job.signal.aborted) {
        await notifyUploadCancelled(cid, job.id, null);
        return "cancelled";
      }
      throw err;
    } finally {
      endUpload(job.id);
    }
  }

  async function sendFiles(fileList) {
    const files = [...(fileList || [])].filter(Boolean);
    if (!files.length) {
      setFlash(t.noFileSelected || "فایلی انتخاب نشد");
      return;
    }
    if (!active) {
      setFlash(t.openChatFirst || "ابتدا یک گفتگو را باز کنید");
      return;
    }
    const cid = Number(active);
    setAttachMenuOpen(false);
    setEmojiOpen(false);
    setFlash(`${t.uploadingFiles || "در حال ارسال…"} (${files.length})`);
    const ios = isIos();
    let prepared = files;
    try {
      // iOS: skip HEIC compress; hard-timeout 2.5s → upload original
      prepared = await compressFilesForUpload(files, { ios, timeoutMs: 2500 });
    } catch {
      prepared = files;
    }
    const errors = [];
    let cancelled = 0;
    let sent = 0;
    for (const file of prepared) {
      const why = rejectReason(file);
      if (why === "too_large") {
        errors.push(`${file.name || "file"}: ${t.fileTooLarge}`);
        continue;
      }
      if (why === "type") {
        errors.push(`${file.name || "file"}: ${t.fileTypeInvalid}`);
        continue;
      }
      const label = file.name || "file";
      try {
        // Always pass a filename — iOS blobs / HEIC sometimes lack a stable name in FormData.
        const filename = file.name || `upload-${Date.now()}.bin`;
        const outcome = await uploadOne(cid, file, filename);
        if (outcome === "cancelled") cancelled += 1;
        else sent += 1;
      } catch (err) {
        const msg = err?.code === "timeout"
          ? (t.uploadTimedOut || err.message)
          : (err?.message || t.serverDown);
        errors.push(`${label}: ${msg}`);
      }
    }
    if (errors.length) {
      setFlash(errors.join(" · "), { kind: "error", ms: 5500 });
    } else if (cancelled && !sent) {
      setFlash(t.sendCancelled || "ارسال لغو شد", { kind: "info", ms: 2500 });
    } else {
      setFlash(t.filesSent || "فایل ارسال شد", { kind: "success", ms: 2500 });
    }
  }

  async function sendFile(e) {
    // iOS Safari: FileList is live — copy File refs BEFORE clear / setState.
    const input = e.target;
    const raw = Array.from(input.files || []);
    input.value = "";
    if (!raw.length) {
      setFlash(t.noFileSelected || "فایلی انتخاب نشد");
      return;
    }
    setFlash(`${t.uploadingFiles || "در حال ارسال…"} (${raw.length})`);
    await sendFiles(raw);
  }

  function onComposerPaste(e) {
    // Image clipboard items use the same upload path as the photo/file picker.
    // Text-only paste is not prevented, so normal typing paste still works.
    handleComposerPaste(e, (images) => { sendFiles(images); });
  }

  function dtHasFiles(e) {
    return [...(e.dataTransfer?.types || [])].includes("Files");
  }

  function onThreadDragEnter(e) {
    if (!dtHasFiles(e) || !active) return;
    e.preventDefault();
    dropDepthRef.current += 1;
    setDropActive(true);
  }

  function onThreadDragOver(e) {
    if (!dtHasFiles(e) || !active) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }

  function onThreadDragLeave(e) {
    if (!dtHasFiles(e)) return;
    dropDepthRef.current = Math.max(0, dropDepthRef.current - 1);
    if (dropDepthRef.current === 0) setDropActive(false);
  }

  async function onThreadDrop(e) {
    if (!dtHasFiles(e)) return;
    e.preventDefault();
    dropDepthRef.current = 0;
    setDropActive(false);
    setAttachMenuOpen(false);
    await sendFiles(e.dataTransfer?.files);
  }

  function explainUpload(res, data, err) {
    if (!res) return err?.message ? `${t.serverDown} (${err.message})` : t.serverDown;
    const code = data?.error || err?.code || "";
    if (res.status === 413 || code === "file_too_large" || code === "LIMIT_FILE_SIZE") return `${t.fileTooLarge} (413)`;
    if (code === "file_type_not_allowed" || code === "avatar_type_not_allowed") return data?.message || t.fileTypeInvalid;
    if (code === "timeout") return t.uploadTimedOut || "ارسال فایل طولانی شد. دوباره تلاش کنید.";
    if (code === "network") return err?.message ? `${t.serverDown} (${err.message})` : t.serverDown;
    const detail = data?.message || code;
    return detail ? `${detail} (${res.status})` : `${t.errorGeneric} (${res.status})`;
  }

  async function postForm(path, { file, fieldName = "file", filename, fields, signal } = {}) {
    // Scale with size so 100 MB files survive slow links (~64 KB/s floor), capped at 30 min.
    const UPLOAD_TIMEOUT_MS = Math.min(30 * 60_000, 60_000 + Math.ceil((Number(file?.size) || 0) / 65_536) * 1000);
    function buildBody() {
      const fd = new FormData();
      if (filename != null) fd.append(fieldName, file, filename);
      else fd.append(fieldName, file);
      if (fields) {
        for (const [k, v] of Object.entries(fields)) {
          if (v != null && v !== "") fd.append(k, String(v));
        }
      }
      return fd;
    }
    function throwAbort(err) {
      if (signal?.aborted) {
        const ce = new Error("cancelled");
        ce.code = "cancelled";
        throw ce;
      }
      if (err?.name === "AbortError") {
        const te = new Error(t.uploadTimedOut || "ارسال فایل طولانی شد. دوباره تلاش کنید.");
        te.code = "timeout";
        throw te;
      }
      throw err;
    }
    async function attempt(url) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), UPLOAD_TIMEOUT_MS);
      const onUserAbort = () => ac.abort();
      if (signal) {
        if (signal.aborted) ac.abort();
        else signal.addEventListener("abort", onUserAbort, { once: true });
      }
      try {
        return await fetch(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: buildBody(),
          signal: ac.signal
        });
      } catch (err) {
        throwAbort(err);
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onUserAbort);
      }
    }
    const direct = directApiUrl(path);
    const first = uploadUrl(path);
    let res;
    try {
      res = await attempt(first);
    } catch (err) {
      if (err?.code === "cancelled" || signal?.aborted) throw err;
      // Proxy hang/timeout/network: one retry via direct Render (MCI may allow it).
      if (first !== direct) {
        try {
          return await attempt(direct);
        } catch (err2) {
          if (err2?.code === "cancelled" || signal?.aborted) throw err2;
          const net = new Error(err2?.message || err?.message || "Failed to fetch");
          net.code = err2?.code === "timeout" || err?.code === "timeout" ? "timeout" : "network";
          throw net;
        }
      }
      const net = new Error(err?.message || "Failed to fetch");
      net.code = err?.code === "timeout" ? "timeout" : "network";
      throw net;
    }
    // Retry direct only on clear SPA HTML (proxy miss) — never because
    // Content-Type is non-json when the API already returned an error body.
    if (first !== direct && isSpaHtmlResponse(res)) {
      try {
        return await attempt(direct);
      } catch (err) {
        const net = new Error(err?.message || "Failed to fetch");
        net.code = err?.code === "timeout" ? "timeout" : "network";
        throw net;
      }
    }
    return res;
  }

  async function takeSavedMessage(res) {
    let data = {};
    try { data = await res.json(); } catch { data = {}; }
    if (!res.ok || !data?.id) {
      const err = new Error(explainUpload(res, data));
      err.code = data?.error || "";
      err.status = res.status;
      throw err;
    }
    setMessages((m) => {
      if (m.some((row) => Number(row.id) === Number(data.id))) return m;
      const next = [...m, data];
      writeMsgCache(active, next);
      return next;
    });
    const cid = Number(active);
    const preview = data?.body || (data?.file_id || data?.file_name ? (t.notifFile || "یک فایل") : "") || null;
    setConvs((list) => sortConvs(list.map((c) => (
      sameConvId(c.id, cid)
        ? {
            ...c,
            last_body: preview || c.last_body,
            last_at: data?.created_at || c.last_at
          }
        : c
    ))));
    return data;
  }

  async function uploadBlobAsFile(blob, filename, durationSec = null) {
    if (!blob) return;
    if (!active) {
      setFlash(t.openChatFirst || "ابتدا یک گفتگو را باز کنید");
      return;
    }
    setFlash(t.uploadingFiles || "در حال ارسال…");
    const fields = {};
    if (durationSec != null && Number(durationSec) > 0) {
      fields.duration_sec = String(Math.round(Number(durationSec)));
    }
    try {
      const outcome = await uploadOne(Number(active), blob, filename, fields);
      if (outcome === "cancelled") {
        setFlash(t.sendCancelled || "ارسال لغو شد", { kind: "info", ms: 2500 });
      } else {
        setFlash(t.filesSent || "فایل ارسال شد", { kind: "success", ms: 2500 });
      }
    } catch (err) {
      setFlash(err?.message || t.errorGeneric, { kind: "error", ms: 5500 });
    }
  }

  function pickRecorderMime() {
    const ios = isIos();
    const candidates = ios
      ? ["audio/mp4", "audio/aac", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/ogg"]
      : ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/ogg", "audio/mp4", "audio/aac"];
    if (!window.MediaRecorder) return ios ? "audio/mp4" : "";
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported?.(c)) return c;
    }
    return ios ? "audio/mp4" : "";
  }

  function voiceExt(type) {
    const tpe = String(type || "").toLowerCase();
    if (tpe.includes("ogg")) return "ogg";
    if (tpe.includes("mp4") || tpe.includes("aac") || tpe.includes("m4a")) return "m4a";
    return "webm";
  }

  async function startVoiceRecording() {
    if (recording || !active) return;
    setFlash("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setFlash(t.micDenied || t.mediaError);
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      const mime = pickRecorderMime();
      const rec = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      recordChunksRef.current = [];
      mediaRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size) recordChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
        setRecording(false);
        const chunks = recordChunksRef.current;
        recordChunksRef.current = [];
        try { stream.getTracks().forEach((tr) => tr.stop()); } catch { /* */ }
        recordStreamRef.current = null;
        mediaRecorderRef.current = null;
        const type = rec.mimeType || mime || (isIos() ? "audio/mp4" : "audio/webm");
        const blob = new Blob(chunks, { type });
        const elapsedMs = recordStartedAtRef.current
          ? Math.max(0, Date.now() - recordStartedAtRef.current)
          : (recordSecsRef.current || 0) * 1000;
        recordStartedAtRef.current = 0;
        // Short but valid clips often finish before the 1s tick — use wall-clock, min 1s when audio exists.
        let dur = Math.max(0, Math.round(elapsedMs / 1000));
        if (blob.size >= 200 && dur < 1) dur = 1;
        setRecordSecs(0);
        recordSecsRef.current = 0;
        if (blob.size < 200) {
          setFlash(t.voiceTooShort || t.errorGeneric);
          setTimeout(() => setFlash(""), 2500);
          return;
        }
        const ext = voiceExt(type);
        try {
          await uploadBlobAsFile(blob, `voice-${Date.now()}.${ext}`, dur);
        } catch (err) {
          setFlash(err?.message || t.serverDown);
          setTimeout(() => setFlash(""), 3500);
        }
      };
      recordStartedAtRef.current = Date.now();
      rec.start(250);
      setRecording(true);
      setRecordSecs(0);
      clearInterval(recordTimerRef.current);
      recordSecsRef.current = 0;
      recordTimerRef.current = setInterval(() => {
        const sec = recordStartedAtRef.current
          ? Math.max(0, Math.floor((Date.now() - recordStartedAtRef.current) / 1000))
          : recordSecsRef.current + 1;
        recordSecsRef.current = sec;
        setRecordSecs(sec);
      }, 250);
    } catch {
      setFlash(t.micDenied || t.mediaError);
      setRecording(false);
    }
  }

  function stopVoiceRecording(send = true) {
    clearInterval(recordTimerRef.current);
    recordTimerRef.current = null;
    const rec = mediaRecorderRef.current;
    setRecording(false);
    if (!send) {
      setRecordSecs(0);
      recordSecsRef.current = 0;
    }
    if (!rec) return;
    if (!send) {
      rec.ondataavailable = null;
      rec.onstop = () => {
        recordChunksRef.current = [];
        recordStreamRef.current?.getTracks?.().forEach((tr) => tr.stop());
        recordStreamRef.current = null;
      };
      try { if (rec.state !== "inactive") rec.stop(); } catch { /* */ }
      mediaRecorderRef.current = null;
      return;
    }
    try {
      if (rec.state === "recording" && typeof rec.requestData === "function") rec.requestData();
    } catch { /* */ }
    try { if (rec.state !== "inactive") rec.stop(); } catch { /* */ }
    mediaRecorderRef.current = null;
  }

  async function persistCallLog(info) {
    if (!info?.peerId && !info?.conversationId) return;
    try {
      await fetch(apiUrl("/api/call-logs"), {
        method: "POST",
        headers,
        body: JSON.stringify({
          peer_id: info.peerId || undefined,
          conversation_id: info.conversationId || undefined,
          mode: info.mode || undefined,
          video: !!info.video,
          direction: info.direction || "out",
          duration_sec: info.duration_sec || 0,
          status: info.status || "ended",
          started_at: info.started_at || null
        })
      });
    } catch { /* ignore */ }
  }

  function onSidebarPointerDown(e) {
    if (window.matchMedia && window.matchMedia("(max-width: 800px)").matches) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarW || document.querySelector(".shell")?.querySelector(".list")?.offsetWidth || 320;
    const rtl = document.documentElement.getAttribute("dir") === "rtl";
    sidebarDragRef.current = { startX, startW, rtl };
    function onMove(ev) {
      const d = sidebarDragRef.current;
      if (!d) return;
      const dx = ev.clientX - d.startX;
      const next = d.rtl ? d.startW - dx : d.startW + dx;
      const max = Math.floor(window.innerWidth * 0.5);
      const clamped = Math.max(240, Math.min(max, next));
      setSidebarW(clamped);
    }
    function onUp() {
      sidebarDragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setSidebarW((w) => {
        if (w != null) {
          try { localStorage.setItem("cpgchat-sidebar-w", String(w)); } catch { /* */ }
        }
        return w;
      });
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  async function loadSharedFiles() {
    try {
      const res = await fetch(apiUrl("/api/files"), { headers });
      const rows = await res.json();
      setSharedFiles(Array.isArray(rows) ? rows : []);
    } catch {
      setSharedFiles([]);
    }
  }

  async function loadCallLogs() {
    try {
      const res = await fetch(apiUrl("/api/call-logs"), { headers });
      const rows = await res.json();
      setCallLogs(Array.isArray(rows) ? rows : []);
    } catch {
      setCallLogs([]);
    }
  }

  async function downloadSharedFile(f) {
    try {
      setFlash(t.downloading || "در حال دانلود…", { kind: "info", ms: 0 });
      const res = await fetch(fileApiUrl(`/api/files/${f.id}`), { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        const err = new Error(`http_${res.status}`);
        err.status = res.status;
        throw err;
      }
      const blob = await res.blob();
      const status = await saveBlob(blob, f.name || "file", f.mime || blob.type);
      const flash = saveResultFlash(status, t);
      setFlash(flash.msg, { kind: flash.kind, ms: flash.kind === "error" ? 4500 : 2500 });
    } catch (err) {
      setFlash(mapDownloadError(err, t), { kind: "error", ms: 4500 });
    }
  }

  async function downloadMessageFile(m) {
    setCtxMenu(null);
    if (!m?.file_id) return;
    try {
      setFlash(t.downloading || "در حال دانلود…", { kind: "info", ms: 0 });
      const res = await fetch(fileApiUrl(`/api/files/${m.file_id}`), {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        const err = new Error(`http_${res.status}`);
        err.status = res.status;
        throw err;
      }
      const blob = await res.blob();
      const status = await saveBlob(blob, m.file_name || "file", m.file_mime || blob.type);
      const flash = saveResultFlash(status, t);
      setFlash(flash.msg, { kind: flash.kind, ms: flash.kind === "error" ? 4500 : 2500 });
    } catch (err) {
      setFlash(mapDownloadError(err, t), { kind: "error", ms: 4500 });
    }
  }

  function openDmWithPeer(peerId) {
    const existing = convs.find((c) => c.type === "dm" && Number(c.peer?.id) === Number(peerId));
    if (existing) {
      setActive(existing.id);
      setView("chats");
      setMobileList(false);
      return;
    }
    setView("chats");
    prefetchUsers(token).catch(() => {});
    setNewChat(true);
  }

  async function deleteMessage(m) {
    if (!active || !m?.id) return;
    setCtxMenu(null);
    const res = await fetch(apiUrl(`/api/conversations/${active}/messages/${m.id}`), {
      method: "DELETE",
      headers
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data?.error === "already_seen") setFlash(t.alreadySeen || "گیرنده این پیام را دیده است");
      else setFlash(mapCallError(data.error) || `${t.errorGeneric} (${res.status})`);
      return;
    }
    setMessages((list) => list.map((row) => (
      Number(row.id) === Number(m.id)
        ? { ...row, deleted: 1, body: "", file_id: null, file_name: null, reply_to: null, reactions: [] }
        : row
    )));
  }

  async function toggleReaction(m, emoji) {
    if (!active || !m?.id || !emoji) return;
    setCtxMenu(null);
    setReactStripId(null);
    const res = await fetch(apiUrl(`/api/conversations/${active}/messages/${m.id}/reactions`), {
      method: "POST",
      headers,
      body: JSON.stringify({ emoji })
    });
    if (!res.ok) {
      setFlash(t.errorGeneric);
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (Array.isArray(data.reactions)) {
      setMessages((list) => list.map((row) => (
        Number(row.id) === Number(m.id) ? { ...row, reactions: data.reactions } : row
      )));
    }
  }

  function toggleForwardTarget(id) {
    setForwardTargets((prev) => {
      const next = new Set(prev);
      const n = Number(id);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  }

  async function forwardToTargets(ids, msgOverride = null) {
    const msg = msgOverride || forwardMsg;
    const srcActive = active;
    if (!srcActive || !msg?.id) return;
    const targets = [...new Set((ids || []).map(Number).filter((n) => n > 0))];
    if (!targets.length) return;
    // Close modal + lock BEFORE fetch so slow networks cannot re-fire a forward loop.
    if (forwardBusyRef.current) return;
    forwardBusyRef.current = true;
    setForwardMsg(null);
    setForwardTargets(new Set());
    try {
      const res = await fetch(apiUrl(`/api/conversations/${srcActive}/messages/${msg.id}/forward`), {
        method: "POST",
        headers,
        body: JSON.stringify(
          targets.length === 1
            ? { target_conversation_id: targets[0] }
            : { target_conversation_ids: targets }
        )
      });
      if (!res.ok) {
        setFlash(t.errorGeneric);
        return;
      }
      const data = await res.json().catch(() => null);
      if (targets.length === 1 && Number(targets[0]) === Number(srcActive) && data?.id) {
        setMessages((list) => (list.some((m) => Number(m.id) === Number(data.id)) ? list : [...list, data]));
      }
      if (targets.length === 1 && convs.some((c) => isSavedConv(c) && Number(c.id) === Number(targets[0]))) {
        setFlash(t.savedToSaved || "Saved");
      } else {
        setFlash((t.forwardedToN || "Forwarded to {n} chats").replace("{n}", String(targets.length)));
      }
      setTimeout(() => setFlash(""), 2500);
    } finally {
      forwardBusyRef.current = false;
    }
  }

  async function forwardTo(targetId) {
    await forwardToTargets([targetId]);
  }

  async function saveToSavedMessages(msg) {
    const m = msg || forwardMsg;
    if (!active || !m?.id) return;
    let saved = convs.find((c) => isSavedConv(c));
    if (!saved) {
      try {
        const list = await fetch(apiUrl("/api/conversations"), { headers }).then((r) => r.json());
        if (Array.isArray(list)) {
          setConvs(sortConvs(list));
          saved = list.find((c) => isSavedConv(c));
        }
      } catch { /* */ }
    }
    if (!saved) {
      setFlash(t.errorGeneric);
      return;
    }
    setForwardMsg(null);
    setForwardTargets(new Set());
    await forwardToTargets([saved.id], m);
  }

  async function leaveConversation(cid) {
    const res = await fetch(apiUrl(`/api/conversations/${cid}/membership`), { method: "DELETE", headers });
    if (!res.ok) {
      setFlash(t.errorGeneric);
      return;
    }
    setLeaveId(null);
    setHeaderMenu(false);
    setConvs((list) => list.filter((c) => c.id !== cid));
    if (active === cid) {
      setActive(null);
      setMessages([]);
    }
  }

  function mapCallError(code) {
    if (code === "forbidden") return t.forbidden;
    return "";
  }

  function startCall(video) {
    if (!current || current.type !== "dm" || !current.peer?.id) return;
    if (call || groupCall) return;
    setFlash("");
    const peerId = Number(current.peer.id);
    // Immediate ring over socket (+ server Web Push) before media permission / ICE
    try {
      socket?.emit("call:ring", { to: peerId, video: !!video });
    } catch { /* */ }
    setCall({
      role: "caller",
      video: !!video,
      peerId,
      peerName: convTitle(current, t)
    });
  }

  function startGroupCall(video) {
    if (!current || current.type !== "group") return;
    if (call || groupCall) return;
    setFlash("");
    setGroupCall({
      conversationId: Number(current.id),
      title: convTitle(current, t),
      video: !!video,
      invitePeers: true
    });
    setGcallActive((prev) => ({ ...prev, [current.id]: { video: !!video, from: user.id } }));
  }

  function joinGroupCall(video, convId, title) {
    if (call || groupCall) return;
    const cid = Number(convId || current?.id);
    if (!cid) return;
    setFlash("");
    setGroupCall({
      conversationId: cid,
      title: title || convTitle(current, t) || t.groupCall,
      video: !!video,
      invitePeers: false
    });
  }

  async function openCreated(id, conversation) {
    const cid = Number(id);
    setNewChat(false);
    setView("chats");
    setMobileList(false);
    if (conversation) upsertConv(conversation);
    setActive(cid);
    try {
      await loadConvs(cid);
    } catch {
      /* keep cid active even if conv list refetch fails */
    }
    setActive(cid);
  }

  function openContextMenu(e, m) {
    e.preventDefault();
    e.stopPropagation();
    if (m?.deleted) return;
    const x = e.clientX ?? (e.touches?.[0]?.clientX || 0);
    const y = e.clientY ?? (e.touches?.[0]?.clientY || 0);
    const pad = 8;
    const menuW = 220;
    const menuH = 260;
    const left = Math.min(Math.max(pad, x), window.innerWidth - menuW - pad);
    const top = Math.min(Math.max(pad, y), window.innerHeight - menuH - pad);
    setCtxMenu({ x: left, y: top, message: m });
  }

  function onBubbleTouchStart(e, m) {
    clearTimeout(longPressRef.current);
    longPressRef.current = setTimeout(() => {
      openContextMenu(e, m);
    }, 480);
  }

  function onBubbleTouchEnd() {
    clearTimeout(longPressRef.current);
  }

  function messageLooksLikeImage(m) {
    const mime = String(m?.file_mime || "").toLowerCase();
    if (mime.startsWith("image/")) return true;
    return /\.(png|jpe?g|gif|webp|bmp|heic|heif|svg)$/i.test(String(m?.file_name || ""));
  }

  async function blobToPng(blob) {
    const type = String(blob?.type || "").toLowerCase();
    if (type === "image/png") return blob;
    if (typeof createImageBitmap !== "function") return null;
    const bmp = await createImageBitmap(blob);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = bmp.width || 1;
      canvas.height = bmp.height || 1;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(bmp, 0, 0);
      return await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    } finally {
      bmp.close?.();
    }
  }

  async function copyMessage(m) {
    setCtxMenu(null);
    if (!m || m.deleted) return;
    const isFile = !!(m.file_id || m.file_name);
    if (isFile && m.file_id) {
      try {
        setFlash(t.copyingFile || "در حال کپی فایل…");
        const name = m.file_name || "file";
        const image = messageLooksLikeImage(m);
        let wrote = false;
        // clipboard.write must start inside the click. Pass a Promise so the
        // image fetch does not expire the user gesture (Safari/Chrome).
        if (image && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
          try {
            const pngPromise = (async () => {
              const res = await fetch(fileApiUrl(`/api/files/${m.file_id}`), {
                headers: { Authorization: `Bearer ${token}` }
              });
              if (!res.ok) throw new Error(`http_${res.status}`);
              const blob = await res.blob();
              const mime = m.file_mime || blob.type || "image/png";
              const typed = blob.type ? blob : new Blob([blob], { type: mime });
              const png = await blobToPng(typed);
              if (!png) throw new Error("png_convert_failed");
              return png;
            })();
            await navigator.clipboard.write([new ClipboardItem({ "image/png": pngPromise })]);
            wrote = true;
          } catch {
            wrote = false;
          }
        }
        if (!wrote && !image && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
          try {
            const res = await fetch(fileApiUrl(`/api/files/${m.file_id}`), {
              headers: { Authorization: `Bearer ${token}` }
            });
            if (!res.ok) throw new Error(`http_${res.status}`);
            const blob = await res.blob();
            const mime = m.file_mime || blob.type || "application/octet-stream";
            const typed = blob.type ? blob : new Blob([blob], { type: mime });
            await navigator.clipboard.write([new ClipboardItem({ [mime]: typed })]);
            wrote = true;
          } catch {
            wrote = false;
          }
        }
        if (wrote) {
          setFlash(t.copied || "کپی شد", { kind: "success", ms: 2500 });
          return;
        }
        const res = await fetch(fileApiUrl(`/api/files/${m.file_id}`), {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) throw new Error(`http_${res.status}`);
        const blob = await res.blob();
        const mime = m.file_mime || blob.type || "application/octet-stream";
        const typed = blob.type ? blob : new Blob([blob], { type: mime });
        const status = await saveBlob(typed, name, mime);
        const flash = saveResultFlash(status, t);
        setFlash(flash.msg, { kind: flash.kind, ms: flash.kind === "error" ? 3500 : 2500 });
      } catch (err) {
        setFlash(mapDownloadError(err, t), { kind: "error", ms: 3500 });
      }
      return;
    }
    const body = snippetOf(m);
    if (!body) return;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(body);
      setFlash(t.copied || "کپی شد");
      setTimeout(() => setFlash(""), 2000);
    } catch {
      setFlash(t.errorGeneric);
    }
  }

  function startReply(m) {
    // Reply preview only — never prefill composer body
    setReplyTo({
      id: m.id,
      body: snippetOf(m) || (m.file_name || ""),
      sender_name: m.sender_name
    });
    setCtxMenu(null);
    setEmojiOpen(false);
    setAttachMenuOpen(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  function jumpToReply(id) {
    if (!id) return;
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightId(Number(id));
    setTimeout(() => setHighlightId(null), 1400);
  }

  function insertEmoji(emoji) {
    const el = inputRef.current;
    if (!el) {
      setText((prev) => prev + emoji);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + emoji.length;
      el.setSelectionRange(pos, pos);
    });
  }

  async function saveProfile(e) {
    e?.preventDefault?.();
    setProfileMsg("");
    setProfileErr("");
    const name = String(profileName || "").trim();
    if (!name) {
      setProfileErr(t.missingFields);
      return;
    }
    try {
      const res = await fetch(apiUrl("/api/me"), {
        method: "PATCH",
        headers,
        body: JSON.stringify({ name, unit: profileUnit, locale })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProfileErr(data.error === "missing_fields" ? t.missingFields : (data.message || t.errorGeneric));
        return;
      }
      onUserUpdate?.(data);
      setProfileMsg(t.profileSaved);
    } catch {
      setProfileErr(t.serverDown);
    }
  }

  async function savePassword(e) {
    e?.preventDefault?.();
    setPwMsg("");
    setPwErr("");
    if (!pwCurrent || !pwNew) {
      setPwErr(t.missingFields);
      return;
    }
    if (pwNew.length < 8) {
      setPwErr(t.passwordShort);
      return;
    }
    if (pwNew !== pwConfirm) {
      setPwErr(t.passwordMismatch);
      return;
    }
    try {
      const res = await fetch(apiUrl("/api/me/password"), {
        method: "POST",
        headers,
        body: JSON.stringify({ currentPassword: pwCurrent, newPassword: pwNew })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const map = {
          wrong_password: t.wrongPassword,
          password_short: t.passwordShort,
          missing_fields: t.missingFields
        };
        setPwErr(map[data.error] || data.message || t.errorGeneric);
        return;
      }
      setPwCurrent("");
      setPwNew("");
      setPwConfirm("");
      setPwMsg(t.passwordChanged);
    } catch {
      setPwErr(t.serverDown);
    }
  }

  async function uploadAvatar(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileMsg("");
    setProfileErr("");
    setFlash("");
    let avatarFile = file;
    try {
      avatarFile = await cropSquareFile(file);
    } catch {
      avatarFile = file;
    }
    try {
      const res = await postForm("/api/me/avatar", { file: avatarFile, fieldName: "avatar" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errText = explainUpload(res, data);
        setProfileErr(errText);
        setFlash(errText);
        e.target.value = "";
        return;
      }
      onUserUpdate?.(data);
      setProfileMsg(t.avatarUpdated);
      setFlash("");
    } catch (err) {
      const errText = explainUpload(null, {}, err);
      setProfileErr(errText);
      setFlash(errText);
    }
    e.target.value = "";
  }

  async function patchConvPrefs(cid, patch) {
    try {
      const res = await fetch(apiUrl(`/api/conversations/${cid}/prefs`), {
        method: "PATCH",
        headers,
        body: JSON.stringify(patch)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFlash(data.message || t.errorGeneric);
        return;
      }
      upsertConv(data);
      setHeaderMenu(false);
    } catch {
      setFlash(t.serverDown);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = convs;
    if (q) {
      list = convs.filter((c) => {
        const title = convTitle(c, t).toLowerCase();
        const last = String(c.last_body || "").toLowerCase();
        const email = String(c.peer?.email || "").toLowerCase();
        const pname = String(c.peer?.name || "").toLowerCase();
        return title.includes(q) || last.includes(q) || email.includes(q) || pname.includes(q);
      });
    }
    return sortConvs(list);
  }, [convs, query, t]);

  const threadMatches = useMemo(() => {
    const q = threadQuery.trim().toLowerCase();
    if (!q) return [];
    return messages.filter((m) => !m.deleted && String(m.body || "").toLowerCase().includes(q));
  }, [messages, threadQuery]);

  useEffect(() => {
    setThreadMatchIdx(0);
  }, [threadQuery, active]);

  useEffect(() => {
    if (!threadMatches.length) return;
    const m = threadMatches[Math.min(threadMatchIdx, threadMatches.length - 1)];
    if (!m) return;
    setHighlightId(m.id);
    const el = document.getElementById(`msg-${m.id}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [threadMatchIdx, threadMatches]);

  const current = convs.find((c) => c.id === active);
  const isGroup = current?.type === "group";
  const peerOnline = current?.type === "dm" && current.peer?.id && onlineIds.has(Number(current.peer.id));

  function go(next) {
    setView(next);
    setMenuOpen(false);
    setHeaderMenu(false);
    if (next === "chats") setMobileList(true);
    else setMobileList(false);
  }

  const overlay = call && socket ? (
    <CallOverlay
      t={t}
      socket={socket}
      call={call}
      iceServers={iceServers}
      turnReady={turnReady}
      onSendFile={() => {
        setView("chats");
        openNativePicker(fileRef);
      }}
      onEnd={(info) => {
        setCall(null);
        if (info) persistCallLog(info);
      }}
    />
  ) : groupCall && socket ? (
    <GroupCallOverlay
      t={t}
      socket={socket}
      call={groupCall}
      iceServers={iceServers}
      turnReady={turnReady}
      selfId={user.id}
      selfName={user.name}
      onEnd={(info) => {
        const cid = groupCall?.conversationId;
        setGroupCall(null);
        if (cid) {
          setGcallActive((prev) => {
            const next = { ...prev };
            delete next[cid];
            return next;
          });
        }
        if (info) persistCallLog(info);
      }}
    />
  ) : null;

  const profileModal = profileUserId ? (
    <ProfileModal
      t={t}
      token={token}
      me={user}
      userId={profileUserId}
      seed={profileSeed}
      onlineHint={onlineIds.has(Number(profileUserId))}
      onClose={() => { setProfileUserId(null); setProfileSeed(null); }}
      onUpdated={(u) => {
        if (Number(u?.id) === Number(user.id)) onUserUpdate?.(u);
        setConvs((list) => list.map((c) => {
          if (c.peer && Number(c.peer.id) === Number(u?.id)) {
            return { ...c, peer: { ...c.peer, ...u } };
          }
          return c;
        }));
      }}
    />
  ) : null;

  function openProfile(id, e, seed) {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    const uid = Number(id);
    if (!uid) return;
    setProfileSeed(seed && typeof seed === "object" ? seed : null);
    setProfileUserId(uid);
  }

  const shellStyle = sidebarW
    ? { ["--sidebar-w"]: `${sidebarW}px` }
    : undefined;

  const drawer = (
    <>
      {menuOpen ? <button type="button" className="nav-backdrop" aria-label="Close menu" onClick={() => setMenuOpen(false)} /> : null}
      <aside className={`nav ${menuOpen ? "open" : ""}`} aria-hidden={!menuOpen}>
        <div className="nav-brand">
          <span className="logo-mark">CPG</span>
          <span className="logo-name">CPGChat</span>
        </div>
        <button type="button" className={view === "chats" ? "active" : ""} onClick={() => go("chats")}>
          <Icon d={ICONS.chats} />
          <span className="nav-label">{t.chats}</span>
        </button>
        <button type="button" className={view === "calls" ? "active" : ""} onClick={() => go("calls")}>
          <Icon d={ICONS.calls} />
          <span className="nav-label">{t.calls}</span>
        </button>
        <button type="button" className={view === "files" ? "active" : ""} onClick={() => go("files")}>
          <Icon d={ICONS.files} />
          <span className="nav-label">{t.files}</span>
        </button>
        <button type="button" className={view === "settings" ? "active" : ""} onClick={() => go("settings")}>
          <Icon d={ICONS.settings} />
          <span className="nav-label">{t.settings}</span>
        </button>
        {isAdmin ? (
          <button type="button" className={view === "admin" ? "active" : ""} onClick={() => go("admin")}>
            <Icon d={ICONS.admin} />
            <span className="nav-label">{t.admin}</span>
          </button>
        ) : null}
        <div className="nav-spacer" />
        <button type="button" onClick={() => { setLocale(locale === "fa" ? "en" : "fa"); setMenuOpen(false); }}>
          <span className="nav-label">{locale === "fa" ? "EN" : "FA"}</span>
        </button>
        <button type="button" onClick={onLogout}>
          <span className="nav-label">{t.logout}</span>
        </button>
        <div className="nav-user" title={meName}>
          <UserAvatar user={user} t={t} token={token} size="sm" />
          <span className="nav-user-name">{meName}</span>
        </div>
      </aside>
    </>
  );

  const listPane = (
    <section className="list">
      <div
        className="sidebar-resizer"
        role="separator"
        aria-orientation="vertical"
        title="Resize"
        onPointerDown={onSidebarPointerDown}
      />
      <header className="list-head">
        <button type="button" className="menu-btn" title="Menu" onClick={() => setMenuOpen(true)}>
          <Icon d={ICONS.menu} size={22} className="" />
        </button>
        <div className="search-wrap">
          <span className="search-icon"><Icon d={ICONS.search} size={16} className="" /></span>
          <input
            className="search"
            placeholder={t.search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button type="button" className="icon-btn" title={t.newChat} onClick={() => { prefetchUsers(token).catch(() => {}); setNewChat(true); }}>+</button>
      </header>
      <div className="list-scroll">
        {filtered.length === 0 ? (
          <div className="empty">{query ? t.emptySearch : t.emptyList}</div>
        ) : (
          filtered.map((c) => {
            const title = convTitle(c, t);
            const aid = convAvatarId(c);
            const online = c.type === "dm"
              ? onlineIds.has(Number(c.peer?.id))
              : (c.member_ids || []).some((id) => Number(id) !== Number(user.id) && onlineIds.has(Number(id)));
            const unread = Number(c.unread_count || 0);
            return (
              <button
                type="button"
                key={c.id}
                className={`conv ${Number(c.id) === Number(active) ? "active" : ""} ${Number(c.pinned) ? "pinned" : ""}`}
                onClick={() => {
                  setActive(Number(c.id));
                  setMobileList(false);
                  setHeaderMenu(false);
                  setView("chats");
                }}
              >
                <span className="avatar-slot">
                  {isSavedConv(c) ? (
                    <span className="avatar saved-avatar" title={title}>
                      <Icon d={ICONS.bookmark} size={22} className="" />
                    </span>
                  ) : c.type === "dm" && c.peer ? (
                    <span
                      role="button"
                      className="profile-hit"
                      onClick={(e) => openProfile(c.peer.id, e, c.peer)}
                      onKeyDown={(e) => { if (e.key === "Enter") openProfile(c.peer.id, e, c.peer); }}
                    >
                      <UserAvatar user={c.peer} t={t} token={token} />
                    </span>
                  ) : (
                    <span className="avatar" style={{ background: avatarColor(aid) }}>
                      {initialOf({ name: title }, t)}
                    </span>
                  )}
                  {!isSavedConv(c) ? (
                    <span className={`dot ${online ? "on" : ""}`} title={online ? t.online : t.offline} />
                  ) : null}
                </span>
                <span className="conv-body">
                  <span className="conv-top">
                    <span className="conv-title">
                      {isSavedConv(c) ? <span className="saved-mark" title={title}>🔖</span> : null}
                      {!isSavedConv(c) && Number(c.pinned) ? <span className="pin-mark" title={t.pinChat}>📌</span> : null}
                      {Number(c.muted) ? <span className="mute-mark" title={t.muteChat}>🔇</span> : null}
                      {c.kind === "unit" ? <span className="channel-badge unit" title={t.channelKindUnit || "Unit"}>🏢</span> : null}
                      {c.kind === "project" ? <span className="channel-badge project" title={t.channelKindProject || "Project"}>📁</span> : null}
                      {title}
                    </span>
                    <time className="conv-time">{formatTime(c.last_at, locale)}</time>
                  </span>
                  <span className="conv-bottom">
                    <span className="conv-preview">
                      {c.type === "group" && c.kind === "unit" ? `${t.channelKindUnit || "Unit"}${c.unit_key ? ` · ${c.unit_key}` : ""} · ` : ""}
                      {c.type === "group" && c.kind === "project" ? `${t.channelKindProject || "Project"} · ` : ""}
                      {c.type === "group" ? `${t.memberCount.replace("{n}", String(c.member_count || 0))} · ` : ""}
                      {c.last_body || t.emptyRoom}
                    </span>
                    {unread > 0 ? (
                      <span className="unread-badge" title={t.unread}>
                        {unread > 99 ? "99+" : unread}
                      </span>
                    ) : null}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </div>
      <button type="button" className="fab" title={t.newChat} onClick={() => { prefetchUsers(token).catch(() => {}); setNewChat(true); }}>+</button>
      {drawer}
    </section>
  );

  const ctxMessage = ctxMenu?.message;
  function senderCanMutate(m) {
    if (!m || m.deleted || m.pending || String(m.id).startsWith("tmp-")) return false;
    if (Number(m.sender_id) !== Number(user.id)) return false;
    if (isSavedConv(current)) return true;
    return !messageIsRead(m);
  }
  const canEditCtx = senderCanMutate(ctxMessage) && !ctxMessage.file_id && !!String(ctxMessage.body || "").trim();
  const canDeleteCtx = senderCanMutate(ctxMessage);
  const canCopyCtx = ctxMessage && !ctxMessage.deleted && (!!snippetOf(ctxMessage) || !!ctxMessage.file_id);

  const contextMenuEl = ctxMenu ? (
    <div
      className="msg-ctx-menu"
      style={{ left: ctxMenu.x, top: ctxMenu.y }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <button type="button" onClick={() => startReply(ctxMessage)}>{t.reply}</button>
      <button type="button" onClick={() => { setForwardMsg(ctxMessage); setForwardTargets(new Set()); setCtxMenu(null); }}>{t.forward}</button>
      <button type="button" onClick={() => { setCtxMenu(null); saveToSavedMessages(ctxMessage); }}>{t.saveToSaved || t.save}</button>
      {ctxMessage?.file_id ? (
        <button type="button" onClick={() => downloadMessageFile(ctxMessage)}>{t.saveToDevice || t.download}</button>
      ) : null}
      {canCopyCtx ? <button type="button" onClick={() => copyMessage(ctxMessage)}>{t.copy}</button> : null}
      {canEditCtx ? (
        <button type="button" onClick={() => {
          setEditing({ id: ctxMessage.id });
          setText(ctxMessage.body || "");
          setReplyTo(null);
          setCtxMenu(null);
          setTimeout(() => inputRef.current?.focus(), 0);
        }}>{t.editMessage || t.edit}</button>
      ) : null}
      {canDeleteCtx ? (
        <button type="button" className="danger" onClick={() => deleteMessage(ctxMessage)}>{t.deleteMessage}</button>
      ) : null}
    </div>
  ) : null;

  const forwardModal = forwardMsg ? (
    <div className="modal-backdrop" onClick={() => { setForwardMsg(null); setForwardTargets(new Set()); }}>
      <div className="forward-modal" onClick={(e) => e.stopPropagation()}>
        <header className="forward-head">
          <strong>{t.selectChats || t.forwardTo}</strong>
          <button type="button" className="ghost" onClick={() => { setForwardMsg(null); setForwardTargets(new Set()); }} title={t.cancel}>
            <Icon d={ICONS.close} size={18} className="" />
          </button>
        </header>
        <div className="forward-list">
          {sortConvs(convs).map((c) => {
            const selected = forwardTargets.has(Number(c.id));
            return (
              <button
                key={c.id}
                type="button"
                className={`forward-item ${selected ? "selected" : ""}`}
                onClick={() => toggleForwardTarget(c.id)}
              >
                <span className="fwd-check">{selected ? "✓" : ""}</span>
                {isSavedConv(c) ? (
                  <span className="avatar sm saved-avatar">
                    <Icon d={ICONS.bookmark} size={18} className="" />
                  </span>
                ) : (
                  <span className="avatar sm" style={{ background: avatarColor(convAvatarId(c)) }}>
                    {initialOf({ name: convTitle(c, t) }, t)}
                  </span>
                )}
                <span>{convTitle(c, t)}{sameConvId(c.id, active) ? ` (${t.thisChat || "این گفتگو"})` : ""}</span>
              </button>
            );
          })}
          {convs.length === 0 ? (
            <div className="empty">{t.emptyList}</div>
          ) : null}
        </div>
        <footer className="forward-foot">
          <button
            type="button"
            className="forward-save-btn"
            onClick={() => saveToSavedMessages(forwardMsg)}
            title={t.saveToSaved || t.savedMessages}
          >
            <Icon d={ICONS.bookmark} size={16} className="" />
            {t.saveToSaved || "Save"}
          </button>
          <button
            type="button"
            className="primary"
            disabled={forwardTargets.size === 0}
            onClick={() => forwardToTargets([...forwardTargets])}
          >
            {(t.forwardSelected || t.forward + " ({n})").replace("{n}", String(forwardTargets.size))}
          </button>
        </footer>
      </div>
    </div>
  ) : null;

  if (view === "admin" && isAdmin) {
    return (
      <div className="shell-outer">
        <div className={`shell admin-view ${mobileList ? "show-list" : "show-thread"}`} style={shellStyle}>
          {listPane}
          <section className="thread">
            <div className="thread-stage" style={{ background: "var(--bg)", backgroundImage: "none" }}>
              <Admin t={t} token={token} me={user} onBack={backToChats} />
            </div>
          </section>
          {overlay}{profileModal}
        </div>
        {newChat ? (
          <NewChat t={t} token={token} user={user} convs={convs} onClose={() => setNewChat(false)} onOpened={openCreated} onProfile={openProfile} />
        ) : null}
        {contextMenuEl}
        {forwardModal}
      </div>
    );
  }

  if (view === "calls" || view === "files" || view === "settings") {
    return (
      <div className="shell-outer">
        <div className={`shell admin-view ${mobileList ? "show-list" : "show-thread"}`} style={shellStyle}>
          {listPane}
          <section className="thread">
            <div className="panel-view">
              <header className="panel-view-head">
                <button type="button" className="panel-back" onClick={backToChats} title={t.backToChat} aria-label={t.backToChat}>
                  <Icon d={ICONS.back} size={20} className="back-icon" />
                  <span>{t.goBack || "بازگشت"}</span>
                </button>
                <h2>{view === "calls" ? t.calls : view === "files" ? t.files : t.settings}</h2>
              </header>
              {view === "files" ? (
                <div className="panel-scroll">
                  {sharedFiles.length === 0 ? (
                    <div className="empty">{t.emptyFilesList || t.emptyFiles}</div>
                  ) : sharedFiles.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className="panel-row"
                      onClick={() => downloadSharedFile(f)}
                    >
                      <span className={`file-icon ${f.kind || "file"}`}>{(f.kind || "file").slice(0, 3).toUpperCase()}</span>
                      <span className="panel-row-body">
                        <strong>{f.name}</strong>
                        <small>
                          {(f.conversation_title || t.chats)} · {formatBytesLocal(f.size)} · {formatTime(f.created_at, locale)}
                        </small>
                      </span>
                      <span className="panel-row-action">{t.download}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              {view === "calls" ? (
                <div className="panel-scroll">
                  {callLogs.length === 0 ? (
                    <div className="empty">{t.emptyCallsList || t.emptyCalls}</div>
                  ) : callLogs.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="panel-row"
                      onClick={() => openDmWithPeer(c.peer_id)}
                    >
                      <span className="avatar sm" style={{ background: avatarColor(c.peer_id) }}>
                        {initialOf({ name: c.peer_name }, t)}
                      </span>
                      <span className="panel-row-body">
                        <strong>{displayName({ name: c.peer_name }, t)}</strong>
                        <small>
                          {c.direction === "in" ? (t.incomingCallShort || t.incomingCall) : (t.outgoingCall || t.calling)}
                          {" · "}
                          {c.video ? t.video : t.voice}
                          {" · "}
                          {formatCallDur(c.duration_sec)}
                          {" · "}
                          {formatTime(c.started_at, locale)}
                        </small>
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
              {view === "settings" ? (
                <div className="panel-scroll settings-panel">
                  {flash ? (
                    <div className={`banner flash-banner settings-flash ${flashKind === "success" || flashKind === "info" ? "success" : "error"}`} role="status">
                      <span className="flash-banner-text">{flash}</span>
                      <button type="button" className="flash-banner-dismiss" onClick={clearFlash} aria-label={t.close || "×"}>×</button>
                    </div>
                  ) : null}
                  <div className="settings-card settings-card-profile">
                    <strong>{t.profile}</strong>
                    <div className="settings-avatar-row">
                      <UserAvatar user={user} t={t} token={token} size="lg" key={user?.avatar_url || "no-avatar"} />
                      <div className="settings-avatar-actions">
                        <input
                          ref={avatarFileRef}
                          id="settings-avatar-input"
                          className="file-native"
                          type="file"
                          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                          onChange={uploadAvatar}
                        />
                        <button type="button" className="settings-test-btn" onClick={() => avatarFileRef.current?.click()}>
                          {user?.avatar_url ? t.changeAvatar : t.uploadAvatar}
                        </button>
                        <p className="hint">{t.avatarHint}</p>
                      </div>
                    </div>
                    <p className="settings-profile-name">{meName}</p>
                    <form className="settings-form" onSubmit={saveProfile}>
                      <label className="settings-label" htmlFor="settings-display-name">{t.displayName}</label>
                      <input id="settings-display-name" className="settings-input" value={profileName} onChange={(e) => setProfileName(e.target.value)} autoComplete="name" />
                      <label className="settings-label" htmlFor="settings-unit">{t.unit}</label>
                      <input id="settings-unit" className="settings-input" value={profileUnit} onChange={(e) => setProfileUnit(e.target.value)} />
                      <button type="submit" className="settings-primary-btn">{t.saveProfile}</button>
                      {profileMsg ? <p className="settings-ok">{profileMsg}</p> : null}
                      {profileErr ? <p className="settings-err">{profileErr}</p> : null}
                    </form>
                  </div>
                  <div className="settings-card">
                    <strong>{t.changePassword}</strong>
                    <form className="settings-form" onSubmit={savePassword}>
                      <label className="settings-label">{t.currentPassword}</label>
                      <input className="settings-input" type="password" value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} autoComplete="current-password" />
                      <label className="settings-label">{t.newPassword}</label>
                      <input className="settings-input" type="password" value={pwNew} onChange={(e) => setPwNew(e.target.value)} autoComplete="new-password" />
                      <label className="settings-label">{t.confirmPassword}</label>
                      <input className="settings-input" type="password" value={pwConfirm} onChange={(e) => setPwConfirm(e.target.value)} autoComplete="new-password" />
                      <button type="submit" className="settings-primary-btn">{t.savePassword}</button>
                      {pwMsg ? <p className="settings-ok">{pwMsg}</p> : null}
                      {pwErr ? <p className="settings-err">{pwErr}</p> : null}
                    </form>
                  </div>
                  <div className="settings-card">
                    <label className="settings-label">{t.defaultLocale}</label>
                    <div className="settings-row">
                      <button
                        type="button"
                        className={`settings-chip ${locale === "fa" ? "on" : ""}`}
                        onClick={() => setLocale("fa")}
                      >FA</button>
                      <button
                        type="button"
                        className={`settings-chip ${locale === "en" ? "on" : ""}`}
                        onClick={() => setLocale("en")}
                      >EN</button>
                    </div>
                  </div>
                  <div className="settings-card">
                    <strong>{t.notifications || "Notifications"}</strong>
                    <p className="hint">{t.desktopNotifsHint || "Show a system notification when a new message arrives while you are in another chat or the window is in the background."}</p>
                    <p className="hint">{t.pushClosedHint || "For alerts when the mobile app is closed: Add to Home Screen, then allow notifications (iOS 16.4+)."}</p>
                    <div className="settings-toggle-row">
                      <span>{t.desktopNotifs || "Desktop notifications"}</span>
                      <button
                        type="button"
                        className={`settings-toggle ${desktopNotifs ? "on" : ""}`}
                        role="switch"
                        aria-checked={desktopNotifs}
                        onClick={() => setDesktopNotifsPref(!desktopNotifs)}
                        title={t.desktopNotifs || "Desktop notifications"}
                      />
                    </div>
                    {notifPerm !== "granted" && notifPerm !== "unsupported" ? (
                      <button type="button" className="settings-primary-btn" onClick={enableDesktopNotifs}>
                        {t.enableNotifications || "فعال‌کردن اعلان"}
                      </button>
                    ) : null}
                    <p className={`settings-perm ${notifPerm === "granted" ? "granted" : notifPerm === "denied" ? "denied" : ""}`}>
                      {notifPerm === "unsupported"
                        ? (t.notifUnsupported || "This browser does not support notifications.")
                        : notifPerm === "granted"
                          ? (t.notifGranted || "Permission: granted")
                          : notifPerm === "denied"
                            ? (t.notifDenied || "Permission: denied — enable it in browser settings.")
                            : (t.notifDefault || "Permission: not requested yet")}
                    </p>
                    <button
                      type="button"
                      className="settings-test-btn"
                      disabled={!(desktopNotifs && notifPerm === "granted")}
                      onClick={sendTestNotification}
                    >
                      {t.notifTest || "Send test notification"}
                    </button>
                    <label className="settings-label" style={{ marginTop: 14 }}>{t.notifMessages || "Messages"}</label>
                    <select
                      className="settings-input"
                      value={notifPrefs.messages}
                      onChange={(e) => saveNotifPrefs({ messages: e.target.value })}
                    >
                      <option value="all">{t.notifMessagesAll || "All messages"}</option>
                      <option value="mentions_only">{t.notifMessagesMentions || "Mentions only"}</option>
                      <option value="off">{t.notifMessagesOff || "Off"}</option>
                    </select>
                    <div className="settings-toggle-row">
                      <span>{t.notifCalls || "Call invites"}</span>
                      <button
                        type="button"
                        className={`settings-toggle ${notifPrefs.calls ? "on" : ""}`}
                        role="switch"
                        aria-checked={!!notifPrefs.calls}
                        onClick={() => saveNotifPrefs({ calls: notifPrefs.calls ? 0 : 1 })}
                      />
                    </div>
                    <div className="settings-toggle-row">
                      <span>{t.notifSound || "Sound"}</span>
                      <button
                        type="button"
                        className={`settings-toggle ${notifPrefs.sound ? "on" : ""}`}
                        role="switch"
                        aria-checked={!!notifPrefs.sound}
                        onClick={() => saveNotifPrefs({ sound: notifPrefs.sound ? 0 : 1 })}
                      />
                    </div>
                    <div className="settings-toggle-row">
                      <span>{t.notifPreview || "Show message preview"}</span>
                      <button
                        type="button"
                        className={`settings-toggle ${notifPrefs.preview ? "on" : ""}`}
                        role="switch"
                        aria-checked={!!notifPrefs.preview}
                        onClick={() => saveNotifPrefs({ preview: notifPrefs.preview ? 0 : 1 })}
                      />
                    </div>
                  </div>
                  <div className="settings-card">
                    <strong>{t.maxUpload || "Max upload size"}</strong>
                    <p className="hint">{t.maxUploadHint || "Up to 100 MB per file (images, video, audio, documents)."}</p>
                  </div>
                  <div className="settings-card">
                    <strong>{t.certSetup || "HTTPS / certificate"}</strong>
                    <p className="hint">{t.certInstalledMsg || "گواهی امنیتی روی این سیستم نصب است."}</p>
                    <p className="settings-ok">{t.certInstalledOk || "گواهی نصب شد."}</p>
                  </div>
                  <div className="settings-card">
                    <button type="button" className="danger-btn" onClick={onLogout}>{t.logout}</button>
                  </div>
                </div>
              ) : null}
            </div>
          </section>
          {overlay}{profileModal}
        </div>
        {newChat ? (
          <NewChat t={t} token={token} user={user} convs={convs} onClose={() => setNewChat(false)} onOpened={openCreated} onProfile={openProfile} />
        ) : null}
        {contextMenuEl}
        {forwardModal}
      </div>
    );
  }

  return (
    <div className="shell-outer">
      <div className={`shell ${mobileList ? "show-list" : "show-thread"}`} style={shellStyle}>
        {listPane}
        <section className="thread">
          {current ? (
            <div
              className={`thread-stage ${dropActive ? "drop-on" : ""}`}
              onDragEnter={onThreadDragEnter}
              onDragOver={onThreadDragOver}
              onDragLeave={onThreadDragLeave}
              onDrop={onThreadDrop}
            >
              {dropActive ? (
                <div className="drop-overlay" aria-hidden="true">
                  <strong>{t.dropFilesHere || "فایل را رها کنید"}</strong>
                  <span>{t.dropFilesHint || ""}</span>
                </div>
              ) : null}
              <header className="thread-head">
                <button type="button" className="ghost back" onClick={() => setMobileList(true)} title={t.back}>
                  <Icon d={ICONS.back} size={20} className="back-icon" />
                </button>
                <div className="thread-who">
                  {isSavedConv(current) ? (
                    <span className="avatar saved-avatar" title={convTitle(current, t)}>
                      <Icon d={ICONS.bookmark} size={22} className="" />
                    </span>
                  ) : current.type === "dm" && current.peer ? (
                    <span
                      role="button"
                      className="profile-hit"
                      onClick={(e) => openProfile(current.peer.id, e, current.peer)}
                    >
                      <UserAvatar user={current.peer} t={t} token={token} />
                    </span>
                  ) : (
                    <span className="avatar" style={{ background: avatarColor(convAvatarId(current)) }}>
                      {initialOf({ name: convTitle(current, t) }, t)}
                    </span>
                  )}
                  <div>
                    <strong className="thread-title">
                      {isSavedConv(current) ? <span className="saved-mark">🔖</span> : null}
                      {!isSavedConv(current) && Number(current.pinned) ? <span className="pin-mark">📌</span> : null}
                      {convTitle(current, t)}
                    </strong>
                    <div className="thread-sub">
                      {(() => {
                        if (isSavedConv(current)) return t.savedMessagesHint || t.emptyRoom;
                        const typers = Object.keys(typingMap[current.id] || {});
                        if (typers.length) {
                          if (typers.length === 1 && current.type === "dm" && current.peer) {
                            return (t.typing || "{name} is typing…").replace("{name}", convTitle(current, t));
                          }
                          if (typers.length === 1) {
                            return (t.typing || "{name} is typing…").replace("{name}", t.user);
                          }
                          return t.typingMany || "Several people are typing…";
                        }
                        if (isGroup && gcallActive[current.id]) {
                          return t.groupCallActive || "Call in progress — tap to join";
                        }
                        return isGroup
                          ? t.memberCount.replace("{n}", String(current.member_count || current.member_ids?.length || 0))
                          : (peerOnline ? t.online : t.offline);
                      })()}
                    </div>
                  </div>
                </div>
                <div className="call-btns">
                  {isSavedConv(current) ? null : current.type === "dm" ? (
                    <>
                      <button type="button" className="ghost" title={t.voice} onClick={() => startCall(false)}>
                        <Icon d={ICONS.calls} size={20} className="" />
                      </button>
                      <button type="button" className="ghost" title={t.video} onClick={() => startCall(true)}>
                        <Icon d={ICONS.video} size={20} className="" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="ghost" title={t.voice} onClick={() => (gcallActive[current.id] ? joinGroupCall(false) : startGroupCall(false))}>
                        <Icon d={ICONS.calls} size={20} className="" />
                      </button>
                      <button type="button" className="ghost" title={t.video} onClick={() => (gcallActive[current.id] ? joinGroupCall(true) : startGroupCall(true))}>
                        <Icon d={ICONS.video} size={20} className="" />
                      </button>
                      {gcallActive[current.id] ? (
                        <span className="gcall-live-dot" title={t.groupCallActive || "Call in progress"} />
                      ) : null}
                    </>
                  )}
                  <button
                    type="button"
                    className={`ghost ${threadSearchOpen ? "on" : ""}`}
                    title={t.searchInChat}
                    onClick={() => setThreadSearchOpen((v) => !v)}
                  >
                    <Icon d={ICONS.search} size={20} className="" />
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    title={t.more || t.leaveChat}
                    onClick={(e) => { e.stopPropagation(); setHeaderMenu((v) => !v); }}
                  >
                    <Icon d={ICONS.more} size={20} className="" />
                  </button>
                  {headerMenu ? (
                    <div className="header-menu-pop" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="ghost texty"
                        onClick={() => { setHeaderMenu(false); patchConvPrefs(current.id, { pinned: !Number(current.pinned) }); }}
                      >
                        {Number(current.pinned) ? t.unpinChat : t.pinChat}
                      </button>
                      <button
                        type="button"
                        className="ghost texty"
                        onClick={() => { setHeaderMenu(false); patchConvPrefs(current.id, { muted: !Number(current.muted) }); }}
                      >
                        {Number(current.muted) ? t.unmuteChat : t.muteChat}
                      </button>
                      {leaveId === current.id ? (
                        <>
                          <button type="button" className="ghost texty danger" onClick={() => { setHeaderMenu(false); leaveConversation(current.id); }}>{t.confirm}</button>
                          <button type="button" className="ghost texty" onClick={() => { setLeaveId(null); setHeaderMenu(false); }}>{t.cancel}</button>
                        </>
                      ) : !isSavedConv(current) ? (
                        <button type="button" className="ghost texty" onClick={() => setLeaveId(current.id)}>{t.leaveChat}</button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </header>
              {threadSearchOpen ? (
                <div className="thread-search-bar">
                  <input
                    className="thread-search-input"
                    placeholder={t.searchInChat}
                    value={threadQuery}
                    onChange={(e) => setThreadQuery(e.target.value)}
                    autoFocus
                  />
                  <span className="thread-search-meta">
                    {threadQuery.trim()
                      ? (threadMatches.length
                        ? (t.searchMatches || "{n} matches").replace("{n}", String(threadMatches.length))
                        : t.noMessageMatches)
                      : ""}
                  </span>
                  <button
                    type="button"
                    className="ghost texty"
                    disabled={!threadMatches.length}
                    onClick={() => setThreadMatchIdx((i) => (i - 1 + threadMatches.length) % threadMatches.length)}
                  >{t.jumpPrev}</button>
                  <button
                    type="button"
                    className="ghost texty"
                    disabled={!threadMatches.length}
                    onClick={() => setThreadMatchIdx((i) => (i + 1) % threadMatches.length)}
                  >{t.jumpNext}</button>
                  <button
                    type="button"
                    className="ghost texty"
                    onClick={() => { setThreadQuery(""); setThreadSearchOpen(false); setHighlightId(null); }}
                  >{t.clearSearch}</button>
                </div>
              ) : null}
              {flash ? (
                <div className={`banner flash-banner ${flashKind === "success" || flashKind === "info" ? "success" : "error"}`} role="status">
                  <span className="flash-banner-text">{flash}</span>
                  <button type="button" className="flash-banner-dismiss" onClick={clearFlash} aria-label={t.close || "×"}>×</button>
                </div>
              ) : null}
              <div className="msgs" ref={msgsRef}>
                {messages.length === 0 ? (
                  <div className="empty">{t.emptyRoom}</div>
                ) : messages.map((m) => {
                  const mine = Number(m.sender_id) === Number(user.id);
                  if (m.deleted) {
                    return (
                      <div key={m.id} id={`msg-${m.id}`} className={`msg ${mine ? "mine" : ""} ${m.pending ? "pending" : ""}`}>
                        <div className="bubble deleted">{t.messageDeleted}</div>
                      </div>
                    );
                  }
                  const sender = displayName({ name: m.sender_name }, t);
                  const bodyText = m.file_id && (!m.body || m.body === m.file_name || isMojibakeName(m.body))
                    ? ""
                    : (m.body || "");
                  const reactions = Array.isArray(m.reactions) ? m.reactions : [];
                  const hl = Number(highlightId) === Number(m.id);
                  const stripOpen = Number(reactStripId) === Number(m.id);
                  return (
                    <div
                      key={m.id}
                      id={`msg-${m.id}`}
                      className={`msg ${mine ? "mine" : ""} ${hl ? "msg-highlight" : ""} ${m.pending ? "pending" : ""}`}
                    >
                      <div className={`msg-row ${mine ? "mine" : ""}`}>
                        {!mine ? (
                          <UserAvatar
                            user={{ id: m.sender_id, name: m.sender_name, avatar_url: m.sender_avatar_url }}
                            t={t}
                            token={token}
                            size="sm"
                            className="msg-avatar"
                          />
                        ) : null}
                        <div
                          className={`bubble ${mine ? "mine" : ""}`}
                          onContextMenu={(e) => openContextMenu(e, m)}
                          onTouchStart={(e) => onBubbleTouchStart(e, m)}
                          onTouchEnd={onBubbleTouchEnd}
                          onTouchMove={onBubbleTouchEnd}
                        >
                          {isGroup && !mine ? <div className="msg-name">{sender}</div> : null}
                          {m.forwarded ? <div className="msg-forwarded">{t.forwarded}</div> : null}
                          {m.reply_to ? (
                            <button
                              type="button"
                              className="msg-quote"
                              onClick={() => jumpToReply(m.reply_to.id)}
                            >
                              <span className="msg-quote-name">
                                {m.reply_to.deleted ? t.messageDeleted : displayName({ name: m.reply_to.sender_name }, t)}
                              </span>
                              <span className="msg-quote-body">
                                {m.reply_to.deleted ? t.messageDeleted : (m.reply_to.body || "…")}
                              </span>
                            </button>
                          ) : null}
                          {bodyText ? (
                            <div className="msg-body">
                              {renderMessageBody(
                                bodyText,
                                threadQuery,
                                (chatMembers || []).map((u) => displayName(u, t, u.email)).filter(Boolean)
                              )}
                            </div>
                          ) : null}
                          {m.link_preview ? <LinkPreviewCard preview={m.link_preview} /> : null}
                          {m.file_id ? (
                            <FileCard
                              message={m}
                              token={token}
                              t={t}
                              onPlayed={!mine ? () => markMessagePlayed(active, m.id) : undefined}
                            />
                          ) : null}
                          <div className="bubble-foot">
                            {m.edited_at ? <span className="msg-edited">{t.edited || "ویرایش شد"}</span> : null}
                            <time className="msg-time">{formatTime(m.created_at, locale)}</time>
                            {mine ? (
                              messageIsRead(m)
                                ? <span className="checks read ticks blue" aria-label="read" title="Read">✓✓</span>
                                : <span className="msg-tick" aria-label="sent" title="Sent">✓</span>
                            ) : null}
                          </div>
                        </div>
                        <div className={`msg-hover-tools ${stripOpen ? "open" : ""}`}>
                          <button
                            type="button"
                            className="msg-react-trigger"
                            title={t.addReaction || t.emoji}
                            onClick={(e) => {
                              e.stopPropagation();
                              setReactStripId(stripOpen ? null : m.id);
                              setCtxMenu(null);
                            }}
                          >
                            <Icon d={ICONS.emoji} size={18} className="" />
                          </button>
                        </div>
                      </div>
                      {stripOpen ? (
                        <div className={`msg-react-strip ${mine ? "mine" : ""}`} onClick={(e) => e.stopPropagation()}>
                          {QUICK_REACT.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              className="msg-react-strip-btn"
                              onClick={() => toggleReaction(m, emoji)}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {reactions.length ? (
                        <div className={`msg-reactions ${mine ? "mine" : ""}`}>
                          {reactions.map((r) => (
                            <button
                              key={r.emoji}
                              type="button"
                              className={`react-chip ${r.me ? "me" : ""}`}
                              onClick={() => toggleReaction(m, r.emoji)}
                            >
                              <span>{r.emoji}</span>
                              {r.count > 1 ? <span className="react-count">{r.count}</span> : null}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              {recording ? (
                <div className="reply-bar recording-bar">
                  <span className="rec-dot" aria-hidden="true" />
                  <div className="reply-bar-body">
                    <strong>{t.recording || "Recording…"}</strong>
                    <span>{formatRecTime(recordSecs)} — {t.tapToSendVoice || "Tap mic to send"}</span>
                  </div>
                  <div className="recording-actions">
                    <button type="button" className="ghost" title={t.cancelRecording || t.cancel} onClick={() => stopVoiceRecording(false)}>
                      <Icon d={ICONS.close} size={18} className="" />
                    </button>
                    <button type="button" className="send-rec" title={t.sendRecording || t.send} onClick={() => stopVoiceRecording(true)}>
                      {t.sendRecording || t.send}
                    </button>
                  </div>
                </div>
              ) : null}
              {editing ? (
                <div className="reply-bar">
                  <div className="reply-bar-body">
                    <strong>{t.editingMessage || t.edit}</strong>
                    <span>{text.trim() || "…"}</span>
                  </div>
                  <button type="button" className="ghost" title={t.cancelSend || t.cancel} onClick={() => { setEditing(null); setText(""); }}>
                    <Icon d={ICONS.close} size={18} className="" />
                  </button>
                </div>
              ) : null}
              {replyTo ? (
                <div className="reply-bar">
                  <div className="reply-bar-body">
                    <strong>{t.replyingTo.replace("{name}", displayName({ name: replyTo.sender_name }, t))}</strong>
                    <span>{replyTo.body || "…"}</span>
                  </div>
                  <button type="button" className="ghost" title={t.cancelReply} onClick={() => setReplyTo(null)}>
                    <Icon d={ICONS.close} size={18} className="" />
                  </button>
                </div>
              ) : null}
              {emojiOpen ? (
                <div className="emoji-panel" onClick={(e) => e.stopPropagation()}>
                  {EMOJI_LIST.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className="emoji-btn"
                      onClick={() => insertEmoji(emoji)}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              ) : null}
              {uploadQueue.length ? (
                <div className="upload-stack">
                  {uploadQueue.map((item) => (
                    <div className="upload-bar" key={item.id}>
                      <span className="upload-bar-label">{t.uploadingFiles || "در حال ارسال فایل‌ها…"} · {item.label}</span>
                      <button type="button" className="upload-cancel" onClick={() => cancelUpload(item.id)}>
                        {t.cancelSend || "لغو"}
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
              {(Object.keys(typingMap[active] || {}).length) ? (
                <div className="typing-bar">
                  {current?.type === "dm"
                    ? (t.typing || "{name} is typing…").replace("{name}", convTitle(current, t))
                    : (Object.keys(typingMap[active] || {}).length > 1
                      ? (t.typingMany || "Several people are typing…")
                      : (t.typing || "{name} is typing…").replace("{name}", t.user))}
                </div>
              ) : null}
              <div className="composer-wrap">
                {mentionOpen && mentionCandidates.length ? (
                  <div className="mention-picker" onMouseDown={(e) => e.preventDefault()}>
                    {mentionCandidates.map((u, i) => (
                      <button
                        key={u.id}
                        type="button"
                        className={`mention-item ${i === mentionIndex ? "active" : ""}`}
                        onClick={() => insertMention(u)}
                      >
                        <UserAvatar user={u} t={t} token={token} size="sm" />
                        <span>{displayName(u, t, u.email)}</span>
                        <small>{u.email}</small>
                      </button>
                    ))}
                  </div>
                ) : mentionOpen ? (
                  <div className="mention-picker"><div className="empty">{t.noMentionMatches || "…"}</div></div>
                ) : null}
                {attachMenuOpen ? (
                  <div className="attach-menu" onClick={(e) => e.stopPropagation()}>
                    <label
                      htmlFor="composer-photo-input"
                      className="attach-menu-item"
                      onClick={(e) => {
                        // iOS: native label only — setState/programmatic click in same gesture drops FileList.
                        if (isIos()) {
                          e.stopPropagation();
                          return;
                        }
                        openNativePicker(photoRef);
                        setAttachMenuOpen(false);
                      }}
                    >
                      <Icon d={ICONS.photo} size={20} className="" />
                      <span>{t.attachPhoto || "Photo or Video"}</span>
                    </label>
                    <label
                      htmlFor="composer-file-input"
                      className="attach-menu-item"
                      onClick={(e) => {
                        if (isIos()) {
                          e.stopPropagation();
                          return;
                        }
                        openNativePicker(fileRef);
                        setAttachMenuOpen(false);
                      }}
                    >
                      <Icon d={ICONS.fileDoc} size={20} className="" />
                      <span>{t.attachFile || "File"}</span>
                    </label>
                  </div>
                ) : null}
                <form
                  className="composer-row"
                  onSubmit={(e) => { e.preventDefault(); send(); }}
                >
                  <input
                    id="composer-photo-input"
                    ref={photoRef}
                    className="file-native"
                    type="file"
                    accept="image/*,image/heic,image/heif,video/*"
                    multiple
                    onChange={sendFile}
                  />
                  <input
                    id="composer-file-input"
                    ref={fileRef}
                    className="file-native"
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.png,.jpg,.jpeg,.gif,.webp,.mp3,.m4a,.wav,.ogg,.webm,.mp4,.mov,.avi,.txt,.csv,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/zip,application/octet-stream,image/*,audio/*,video/*"
                    onChange={sendFile}
                  />
                  <div className="composer">
                    {preferDirectAttach() ? (
                      <label
                        htmlFor="composer-file-input"
                        className="attach"
                        title={t.attach}
                        aria-label={t.attach}
                        onClick={(e) => {
                          // One-tap: htmlFor opens the picker. On iOS do NOT setState or .click() here.
                          e.stopPropagation();
                          if (isIos()) return;
                          setEmojiOpen(false);
                          setAttachMenuOpen(false);
                          openNativePicker(fileRef);
                        }}
                      >
                        <Icon d={ICONS.attach} size={22} className="" />
                      </label>
                    ) : (
                      <button
                        type="button"
                        className={`attach ${attachMenuOpen ? "on" : ""}`}
                        title={t.attach}
                        onClick={(e) => {
                          e.stopPropagation();
                          setAttachMenuOpen((v) => !v);
                          setEmojiOpen(false);
                        }}
                      >
                        <Icon d={ICONS.attach} size={22} className="" />
                      </button>
                    )}
                    <textarea
                      ref={inputRef}
                      className="composer-input"
                      value={text}
                      placeholder={t.placeholder}
                      onChange={(e) => { onComposerChange(e.target.value); resizeComposer(e.target); }}
                      onKeyDown={onComposerKeyDown}
                      onPaste={onComposerPaste}
                      onFocus={() => { setAttachMenuOpen(false); setReactStripId(null); }}
                      onBlur={() => emitTypingStop(active)}
                      autoComplete="off"
                      rows={1}
                      onInput={(e) => resizeComposer(e.currentTarget)}
                    />
                    <button
                      type="button"
                      className={`attach emoji-toggle ${emojiOpen ? "on" : ""}`}
                      title={t.emoji}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEmojiOpen((v) => !v);
                        setAttachMenuOpen(false);
                      }}
                    >
                      <Icon d={ICONS.emoji} size={22} className="" />
                    </button>
                  </div>
                  {recording ? (
                    <button
                      className="composer-side mic recording"
                      type="button"
                      title={t.stopRecording || t.sendVoice || t.voice}
                      onClick={(e) => { e.preventDefault(); stopVoiceRecording(true); }}
                    >
                      <span className="rec-secs">{formatRecTime(recordSecs)}</span>
                    </button>
                  ) : text.trim() ? (
                    <button className="composer-side primary" type="submit" title={t.send}>
                      <Icon d={ICONS.send} size={20} className="" />
                    </button>
                  ) : (
                    <button
                      className="composer-side mic"
                      type="button"
                      title={t.recordVoice || t.voice}
                      onClick={(e) => { e.preventDefault(); startVoiceRecording(); }}
                      onContextMenu={(e) => e.preventDefault()}
                    >
                      <Icon d={ICONS.mic} size={20} className="" />
                    </button>
                  )}
                </form>
              </div>
            </div>
          ) : (
            <div className="empty thread-empty">{t.emptyThread}</div>
          )}
        </section>
        {newChat ? (
          <NewChat
            t={t}
            token={token}
            user={user}
            convs={convs}
            onClose={() => setNewChat(false)}
            onOpened={openCreated}
            onProfile={openProfile}
          />
        ) : null}
        {overlay}{profileModal}
      </div>
      {contextMenuEl}
      {forwardModal}
    </div>
  );
}
