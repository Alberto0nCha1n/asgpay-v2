import { eveChannel } from "eve/channels/eve";
import { localDev, none, vercelOidc } from "eve/channels/auth";

// Public DEMO: anyone can chat. Each chat session is its own anonymous demo user with its own
// in-session state (card, policy, payments). No real accounts, no real funds.
export default eveChannel({
  auth: [vercelOidc(), localDev(), none()],
});
