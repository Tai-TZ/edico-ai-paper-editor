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
  /** File tree: who has a file open, and its open comment threads. */
  fileOpenBy: (names: string) => string;
  fileComments: (n: number) => string;
  comments: {
    tab: string;
    tabCount: (n: number) => string;
    empty: string;
    notLive: string;
    composerLabel: string;
    placeholder: string;
    post: string;
    posting: string;
    cancel: string;
    reply: string;
    replyPlaceholder: string;
    resolve: string;
    reopen: string;
    resolved: string;
    edit: string;
    save: string;
    delete: string;
    confirmDelete: string;
    showResolved: (n: number) => string;
    hideResolved: string;
    jump: string;
    passageGone: string;
    readOnly: string;
    formerMember: string;
    toolbar: string;
    toolbarTitle: string;
    failed: string;
    suggestToggle: string;
    suggestHint: string;
    suggestionLabel: string;
    suggested: string;
    deletes: string;
    apply: string;
    applyTitle: string;
    applyCannot: string;
    applyStale: string;
    applyDescription: (author: string) => string;
    tooLongToSuggest: string;
  };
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
    commenter: "Reads, comments on passages and chats with Dico, edits nothing",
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
    empty_comment: "Write something first.",
    comment_too_long: "Comments are limited to 5,000 characters.",
    too_many_comments:
      "This paper has reached its comment limit. Delete resolved threads to add more.",
    reply_to_reply: "Reply to the thread instead.",
    comment_not_found: "That comment was deleted.",
    not_your_comment: "Only its author can change this comment.",
    cannot_resolve: "Only its author or an editor can resolve this thread.",
    invalid_file: "Select a passage in a file to comment on it.",
    anchor_too_long: "That passage could not be pinned. Select it again.",
    suggestion_on_reply: "Suggest an edit in a new thread on the passage.",
    suggestion_needs_passage: "Select the passage you want to change.",
    suggestion_too_long: "The suggested text is too long.",
    suggestion_unchanged: "The suggestion is the same as the passage.",
    not_a_suggestion: "This comment has no suggested edit.",
    snapshot_not_found: "That version was deleted.",
    snapshot_too_large: "The paper is too large to save as a version (over 5 MB of text).",
    too_many_snapshots: "This paper has 200 named versions. Delete some to save more.",
    label_too_long: "Keep the name under 200 characters.",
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
  fileOpenBy: (names) => `Open now: ${names}`,
  fileComments: (n) => `${n} open ${n === 1 ? "comment" : "comments"}`,
  comments: {
    tab: "Comments",
    tabCount: (n) => `Comments (${n})`,
    empty: "No comments yet. Select a passage in the editor and choose Comment.",
    notLive:
      "Comments follow their passage while the paper is open live. Offline, they are matched by the quoted text.",
    composerLabel: "Comment on",
    placeholder: "Write a comment…",
    post: "Comment",
    posting: "Sending…",
    cancel: "Cancel",
    reply: "Reply",
    replyPlaceholder: "Reply…",
    resolve: "Resolve",
    reopen: "Reopen",
    resolved: "Resolved",
    edit: "Edit",
    save: "Save",
    delete: "Delete",
    confirmDelete: "Delete this comment? Its replies are deleted too.",
    showResolved: (n) => `Show resolved (${n})`,
    hideResolved: "Hide resolved",
    jump: "Show in the editor",
    passageGone: "The passage was deleted",
    readOnly: "Your role lets you read comments only.",
    formerMember: "Former member",
    toolbar: "Comment",
    toolbarTitle: "Comment on this passage",
    failed: "Could not load comments.",
    suggestToggle: "Suggest an edit",
    suggestHint: "People who can edit apply it as a change they accept or reject.",
    suggestionLabel: "Suggested text",
    suggested: "Suggested edit",
    deletes: "Delete this passage",
    apply: "Apply",
    applyTitle: "Review this suggestion as a change to accept or reject",
    applyCannot: "Only people who can edit apply suggestions.",
    applyStale: "The passage changed since this suggestion, so it can no longer be applied.",
    applyDescription: (author) => `Suggestion from ${author}`,
    tooLongToSuggest: "Select a shorter passage (under 2,000 characters) to suggest an edit.",
  },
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
    commenter: "Đọc, bình luận từng đoạn và trò chuyện với Dico, không sửa gì",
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
    empty_comment: "Hãy viết nội dung trước.",
    comment_too_long: "Bình luận tối đa 5.000 ký tự.",
    too_many_comments: "Bài đã đạt giới hạn bình luận. Hãy xóa bớt các chuỗi đã xong.",
    reply_to_reply: "Hãy trả lời vào chuỗi bình luận.",
    comment_not_found: "Bình luận này đã bị xóa.",
    not_your_comment: "Chỉ người viết mới sửa được bình luận này.",
    cannot_resolve: "Chỉ người viết hoặc biên tập viên mới đánh dấu xong được.",
    invalid_file: "Hãy chọn một đoạn trong file để bình luận.",
    anchor_too_long: "Không ghim được đoạn này. Hãy chọn lại.",
    suggestion_on_reply: "Hãy đề xuất sửa trong một bình luận mới trên đoạn văn.",
    suggestion_needs_passage: "Hãy chọn đoạn văn muốn sửa.",
    suggestion_too_long: "Đoạn đề xuất quá dài.",
    suggestion_unchanged: "Đề xuất giống hệt đoạn văn hiện tại.",
    not_a_suggestion: "Bình luận này không có đề xuất sửa.",
    snapshot_not_found: "Phiên bản đó đã bị xóa.",
    snapshot_too_large: "Bài quá lớn để lưu thành phiên bản (hơn 5 MB văn bản).",
    too_many_snapshots: "Bài đã có 200 phiên bản đặt tên. Hãy xóa bớt để lưu thêm.",
    label_too_long: "Tên phiên bản tối đa 200 ký tự.",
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
  fileOpenBy: (names) => `Đang mở: ${names}`,
  fileComments: (n) => `${n} bình luận chưa xong`,
  comments: {
    tab: "Bình luận",
    tabCount: (n) => `Bình luận (${n})`,
    empty: "Chưa có bình luận. Hãy chọn một đoạn trong bài rồi bấm Bình luận.",
    notLive:
      "Khi bài đang mở trực tiếp, bình luận đi theo đoạn văn của nó. Khi không trực tiếp, đoạn được tìm theo phần trích dẫn.",
    composerLabel: "Bình luận về",
    placeholder: "Viết bình luận…",
    post: "Gửi bình luận",
    posting: "Đang gửi…",
    cancel: "Hủy",
    reply: "Trả lời",
    replyPlaceholder: "Trả lời…",
    resolve: "Đánh dấu xong",
    reopen: "Mở lại",
    resolved: "Đã xong",
    edit: "Sửa",
    save: "Lưu",
    delete: "Xóa",
    confirmDelete: "Xóa bình luận này? Các trả lời cũng bị xóa theo.",
    showResolved: (n) => `Hiện chuỗi đã xong (${n})`,
    hideResolved: "Ẩn chuỗi đã xong",
    jump: "Xem trong bài",
    passageGone: "Đoạn văn đã bị xóa",
    readOnly: "Vai trò của bạn chỉ đọc được bình luận.",
    formerMember: "Người đã rời",
    toolbar: "Bình luận",
    toolbarTitle: "Bình luận về đoạn này",
    failed: "Không tải được bình luận.",
    suggestToggle: "Đề xuất sửa",
    suggestHint: "Người có quyền sửa sẽ áp dụng nó như một thay đổi để chấp nhận hoặc từ chối.",
    suggestionLabel: "Đoạn đề xuất",
    suggested: "Đề xuất sửa",
    deletes: "Xóa đoạn này",
    apply: "Áp dụng",
    applyTitle: "Xem đề xuất này như một thay đổi để chấp nhận hoặc từ chối",
    applyCannot: "Chỉ người có quyền sửa mới áp dụng được đề xuất.",
    applyStale: "Đoạn văn đã thay đổi sau khi có đề xuất này nên không áp dụng được nữa.",
    applyDescription: (author) => `Đề xuất của ${author}`,
    tooLongToSuggest: "Hãy chọn đoạn ngắn hơn (dưới 2.000 ký tự) để đề xuất sửa.",
  },
};

export function collabCopy(locale: UiLanguage): CollabCopy {
  return locale === "vi" ? VI : EN;
}
