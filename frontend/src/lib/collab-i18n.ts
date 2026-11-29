import type { CollabErrorCode, CollaboratorRole } from "@/lib/api/collaboration-api";
import type { PaperRole } from "@/lib/project-store";
import type { UiLanguage } from "@/lib/researcher-profile";

export type CollabCopy = {
  peopleTitle: string;
  peopleDescription: string;
  owner: string;
  you: string;
  roles: Record<PaperRole, string>;
  roleHelp: Record<CollaboratorRole, string>;
  emailLabel: string;
  emailPlaceholder: string;
  roleLabel: string;
  invite: string;
  inviting: string;
  invited: (email: string) => string;
  devLink: string;
  pending: string;
  expires: (date: string) => string;
  revoke: string;
  remove: (name: string) => string;
  confirmRemove: (name: string) => string;
  leave: string;
  confirmLeave: string;
  seats: (used: number, limit: number) => string;
  changeRole: (name: string) => string;
  errors: Record<CollabErrorCode, string>;
  shared: string;
  sharedBy: (owner: string) => string;
  acceptTitle: string;
  acceptBody: (inviter: string, title: string, role: string) => string;
  acceptButton: string;
  accepting: string;
  wrongAccount: string;
  signInFirst: string;
  signIn: string;
  backToProjects: string;
  live: Record<"off" | "connecting" | "live" | "offline" | "denied", string>;
  liveHelp: Record<"off" | "connecting" | "live" | "offline" | "denied", string>;
  peersLabel: (n: number) => string;
  peerIn: (name: string, file: string) => string;
};

const EN: CollabCopy = {
  peopleTitle: "People",
  peopleDescription:
    "Invite people by e-mail. They join after accepting with that address. Editors change the paper; commenters and viewers read it (commenters can also ask Dico).",
  owner: "Owner",
  you: "you",
  roles: { owner: "Owner", editor: "Editor", commenter: "Commenter", viewer: "Viewer" },
  roleHelp: {
    editor: "Edits the paper and accepts Dico's suggestions",
    commenter: "Reads the paper and chats with Dico, edits nothing",
    viewer: "Reads the paper only",
  },
  emailLabel: "E-mail address",
  emailPlaceholder: "colleague@university.edu",
  roleLabel: "Role",
  invite: "Invite",
  inviting: "Inviting…",
  invited: (email) => `Invitation sent to ${email}.`,
  devLink: "E-mail is not configured here; the invitation link is:",
  pending: "Invited",
  expires: (date) => `expires ${date}`,
  revoke: "Cancel invitation",
  remove: (name) => `Remove ${name}`,
  confirmRemove: (name) => `Remove ${name} from this paper? They lose access right away.`,
  leave: "Leave this paper",
  confirmLeave: "Leave this paper? You lose access until the owner invites you again.",
  seats: (used, limit) => `${used} of ${limit} collaborators on your plan`,
  changeRole: (name) => `Role of ${name}`,
  errors: {
    cannot_invite_owner: "That is your own address.",
    already_collaborator: "This person is already on the paper.",
    collaborator_limit:
      "Your plan's collaborator limit is reached. Upgrade or remove someone first.",
    invite_rate_limited: "Too many invitations in an hour. Try again later.",
    invite_not_found: "This invitation does not exist or was cancelled.",
    invite_used: "This invitation was already used.",
    invite_expired: "This invitation has expired. Ask the owner for a new one.",
    invite_email_mismatch: "This invitation was sent to a different e-mail address.",
    only_owner_can_remove: "Only the owner can remove other people.",
    collaborator_not_found: "This person is no longer on the paper.",
  },
  shared: "Shared with me",
  sharedBy: (owner) => `Shared by ${owner}`,
  acceptTitle: "Join a paper",
  acceptBody: (inviter, title, role) => `${inviter} invited you to “${title}” as ${role}.`,
  acceptButton: "Accept and open",
  accepting: "Joining…",
  wrongAccount:
    "You are signed in with a different e-mail address than the one invited. Sign in with the invited address to accept.",
  signInFirst: "Sign in with the invited e-mail address to accept this invitation.",
  signIn: "Sign in",
  backToProjects: "Back to projects",
  live: {
    off: "",
    connecting: "Connecting…",
    live: "Live",
    offline: "Offline",
    denied: "No access",
  },
  liveHelp: {
    off: "",
    connecting: "Joining live editing of this shared paper.",
    live: "Changes appear for everyone as you type and are saved automatically.",
    offline: "Connection lost. Your changes are kept and sent when it comes back.",
    denied: "Your access to live editing was removed. Reload the page.",
  },
  peersLabel: (n) => `${n} other ${n === 1 ? "person" : "people"} here`,
  peerIn: (name, file) => `${name} · ${file}`,
};

const VI: CollabCopy = {
  peopleTitle: "Mọi người",
  peopleDescription:
    "Mời bằng email. Người được mời tham gia sau khi chấp nhận bằng đúng địa chỉ đó. Biên tập viên sửa được bài; người bình luận và người xem chỉ đọc (người bình luận vẫn hỏi được Dico).",
  owner: "Chủ bài",
  you: "bạn",
  roles: { owner: "Chủ bài", editor: "Biên tập", commenter: "Bình luận", viewer: "Xem" },
  roleHelp: {
    editor: "Sửa bài và chấp nhận đề xuất của Dico",
    commenter: "Đọc bài và trò chuyện với Dico, không sửa gì",
    viewer: "Chỉ đọc bài",
  },
  emailLabel: "Địa chỉ email",
  emailPlaceholder: "dongnghiep@truong.edu.vn",
  roleLabel: "Vai trò",
  invite: "Mời",
  inviting: "Đang mời…",
  invited: (email) => `Đã gửi lời mời tới ${email}.`,
  devLink: "Máy chủ chưa cấu hình email; link mời là:",
  pending: "Đã mời",
  expires: (date) => `hết hạn ${date}`,
  revoke: "Hủy lời mời",
  remove: (name) => `Gỡ ${name}`,
  confirmRemove: (name) => `Gỡ ${name} khỏi bài này? Người đó mất quyền truy cập ngay.`,
  leave: "Rời bài này",
  confirmLeave: "Rời bài này? Bạn sẽ mất quyền truy cập cho đến khi chủ bài mời lại.",
  seats: (used, limit) => `${used}/${limit} người cộng tác theo gói của bạn`,
  changeRole: (name) => `Vai trò của ${name}`,
  errors: {
    cannot_invite_owner: "Đó là địa chỉ của chính bạn.",
    already_collaborator: "Người này đã có trong bài.",
    collaborator_limit: "Đã đạt giới hạn người cộng tác của gói. Hãy nâng cấp hoặc gỡ bớt người.",
    invite_rate_limited: "Bạn đã mời quá nhiều trong một giờ. Vui lòng thử lại sau.",
    invite_not_found: "Lời mời không tồn tại hoặc đã bị hủy.",
    invite_used: "Lời mời này đã được dùng.",
    invite_expired: "Lời mời đã hết hạn. Hãy nhờ chủ bài gửi lời mời mới.",
    invite_email_mismatch: "Lời mời này được gửi tới một địa chỉ email khác.",
    only_owner_can_remove: "Chỉ chủ bài mới gỡ được người khác.",
    collaborator_not_found: "Người này không còn trong bài.",
  },
  shared: "Được chia sẻ với tôi",
  sharedBy: (owner) => `Chia sẻ bởi ${owner}`,
  acceptTitle: "Tham gia một bài",
  acceptBody: (inviter, title, role) => `${inviter} mời bạn vào “${title}” với vai trò ${role}.`,
  acceptButton: "Chấp nhận và mở bài",
  accepting: "Đang tham gia…",
  wrongAccount:
    "Bạn đang đăng nhập bằng email khác với email được mời. Hãy đăng nhập bằng đúng email được mời để chấp nhận.",
  signInFirst: "Hãy đăng nhập bằng email được mời để chấp nhận lời mời này.",
  signIn: "Đăng nhập",
  backToProjects: "Về danh sách dự án",
  live: {
    off: "",
    connecting: "Đang kết nối…",
    live: "Trực tiếp",
    offline: "Mất kết nối",
    denied: "Không có quyền",
  },
  liveHelp: {
    off: "",
    connecting: "Đang tham gia chỉnh sửa trực tiếp bài được chia sẻ.",
    live: "Thay đổi hiện ra cho mọi người ngay khi gõ và được lưu tự động.",
    offline: "Mất kết nối. Thay đổi của bạn vẫn được giữ và sẽ gửi khi có mạng lại.",
    denied: "Quyền chỉnh sửa trực tiếp của bạn đã bị gỡ. Hãy tải lại trang.",
  },
  peersLabel: (n) => `${n} người khác đang ở đây`,
  peerIn: (name, file) => `${name} · ${file}`,
};

export function collabCopy(locale: UiLanguage): CollabCopy {
  return locale === "vi" ? VI : EN;
}
