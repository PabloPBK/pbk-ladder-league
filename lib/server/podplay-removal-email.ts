export const clubRatingStaffEmail = "pablo@pickleballkingdomlynnwood.com";

type SendStaffEmail = (message: { to: string; subject: string; text: string }) => Promise<string>;

export async function notifyPodPlayRemoval(
  taskId: string,
  playerName: string,
  sendEmail: SendStaffEmail,
): Promise<"sent" | "unconfirmed"> {
  const name = playerName.replace(/\s+/g, " ").trim();
  try {
    await sendEmail({
      to: clubRatingStaffEmail,
      subject: "Action needed: remove a rating from PodPlay",
      text: [
        `A PBK staff member requested a PodPlay rating removal for ${name || "a club player"}.`,
        "",
        "Open the PBK overdue queue to review the request and find the player:",
        "https://leagues.zz2pickleball.com/admin/club-rating/overdue",
        "",
        "Remove the player's rating in PodPlay, then select Confirm PodPlay Removal in PBK.",
        `PBK task ID: ${taskId}`,
      ].join("\n"),
    });
    return "sent";
  } catch (error) {
    console.error("Could not confirm PodPlay removal email delivery:", taskId, error);
    return "unconfirmed";
  }
}
