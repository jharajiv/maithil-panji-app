import type { Metadata } from "next";
import { withSocial } from "@/lib/seo";
import { PaagLogo } from "@/components/brand/Logo";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { ConsentChoice } from "@/components/ConsentChoice";

export const metadata: Metadata = withSocial({ title: "Privacy — PAAG Foundation", description: "What PAAG Foundation keeps, who can see it, and how to have it removed.", alternates: { canonical: "/privacy" } }, "/privacy");

const UPDATED = "27 October 2026";
const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim();

function H({ children }: { children: React.ReactNode }) { return <h2 className="font-display mt-9 text-xl font-semibold text-indigo">{children}</h2>; }
function P({ children }: { children: React.ReactNode }) { return <p className="mt-2 leading-relaxed text-foreground/85">{children}</p>; }
function L({ children }: { children: React.ReactNode }) { return <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed text-foreground/85">{children}</ul>; }

export default function Privacy() {
  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto max-w-2xl px-5 pb-20 pt-6">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" /> PAAG Foundation home</Link>
        <PaagLogo height={34} className="mt-5" />
        <h1 className="font-display mt-4 text-3xl font-bold text-indigo sm:text-4xl">Privacy</h1>
        <p className="mt-1 text-sm text-muted-foreground">Last updated {UPDATED}</p>

        <section lang="hi" className="mt-6 rounded-2xl border border-primary/20 bg-primary/5 p-5" aria-label="हिन्दी में सार">
          <h2 className="font-display text-lg font-semibold text-indigo">संक्षेप में (हिन्दी)</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed">
            <li>आपकी वंशावली आपकी है। हम आपकी जानकारी बेचते नहीं हैं और न ही विज्ञापन के लिए किसी को देते हैं।</li>
            <li>जब तक आप “ऑनलाइन सेव करें” नहीं चुनते, आपकी वंशावली सिर्फ़ आपके फ़ोन या कंप्यूटर में रहती है।</li>
            <li>जीवित रिश्तेदारों की जानकारी या फ़ोटो उनकी सहमति से ही डालें।</li>
            <li>वंशावली को सोशल मीडिया या WhatsApp पर दिखाने के लिए “सिर्फ़ देखने वाला” लिंक बनता है। उसमें कोई बदलाव या डाउनलोड नहीं कर सकता। शुरू से जीवित लोगों का सिर्फ़ पहला नाम दिखता है; जन्म-तिथि, गाँव और फ़ोटो छिपे रहते हैं।</li>
            <li>समाचार-पत्र (newsletter) तभी आता है जब आप खुद नाम लिखवाएँ और ईमेल में दिए लिंक से पक्का करें। हर ईमेल में “सदस्यता छोड़ें” का लिंक रहता है।</li>
            <li>सार्वजनिक पन्नों पर एक छोटा सवाल आ सकता है कि क्या हम Google Analytics से विज़िट गिन सकते हैं। “ठीक है” दबाने पर ही गिनती होती है; आपका नाम, ईमेल या वंशावली Google को कभी नहीं जाती। बाद में यहीं नीचे अपना चुनाव बदल सकते हैं।</li>
            <li>चैट में हम सिर्फ़ गिनती रखते हैं: कौन-सा सवाल पूछा गया, कितनी बार चैट समझ नहीं पाई, 👍/👎 कितनी बार दबे। आपके शब्द, नाम या वंशावली इसमें नहीं होते। 👎 दबाने के बाद, सिर्फ़ आपकी हाँ पर, वही एक संदेश और उसका जवाब हमारी टीम को जाता है; टीम उसे सुधार के बाद मिटा देती है।</li>
            <li>अगर आप किसी जीवित रिश्तेदार को वंशावली में जोड़ते हैं, तो आप उन्हें अपनी ओर से WhatsApp संदेश भेज सकते हैं। संदेश के निजी लिंक से वे देख सकते हैं कि क्या लिखा है, और उसे ठीक कर सकते हैं या हटवा सकते हैं। जवाब देना ज़रूरी नहीं है; जवाब न मिलने पर जानकारी वैसी ही रहती है जैसी वंशावली बनाने वाले ने लिखी थी। वे जब चाहें उसी लिंक से सुधार या हटा सकते हैं। हटाने पर वह कार्ड “निजी व्यक्ति” बनकर रहता है: नाम और सारी जानकारी मिट जाती है, सिर्फ़ परिवार का ढाँचा बना रहता है।</li>
            <li>आपकी वंशावली और खाते की जानकारी भारत (मुंबई) के डेटा सेंटर में रखी जाती है। सिर्फ़ चैट सहायक आपके उत्तर समझने के लिए एक AI सेवा (विदेश में) को भेजता है।</li>
            <li>आप चाहें तो परिवार के जन्मदिन की याद ईमेल से पा सकते हैं। यह तभी शुरू होता है जब आप खुद चालू करें, और ईमेल सिर्फ़ आपको जाता है।</li>
            <li>आप जब चाहें अपनी ऑनलाइन वंशावली मिटा सकते हैं (Share → “Delete online copy”)।</li>
          </ul>
        </section>

        <H>Who we are</H>
        <P>This site is run by <Link href="/about" className="underline">PAAG Foundation</Link> (Panji Ancestry &amp; Graph), at paag.org.in. When this page says “we”, it means PAAG Foundation.</P>

        <H>The short version</H>
        <L>
          <li>PAAG Foundation (Panji Ancestry &amp; Graph, paag.org.in) is a community project to help Maithil families record their lineage in the Panji Prabandh tradition.</li>
          <li>Your tree belongs to you. We do not sell your data, show advertising, or pass it to marketers.</li>
          <li>Until you choose to save it online, your tree stays on your own phone or computer.</li>
          <li>You can delete your online tree yourself at any time.</li>
        </L>

        <H>What we keep, and why</H>
        <L>
          <li><strong>Your tree</strong> — names, relationships, and anything you choose to add such as birth year, village, gotra, mool and photos. It is kept on this device. If you save it online, a copy is stored on our database provider so you can open it on other phones and invite relatives.</li>
          <li><strong>Your email address and name</strong> — to sign you in with a one-time code (no password). We use the email address only for sign-in codes and, if you ask, for a message about your tree.</li>
          <li><strong>Sign in with Google</strong> — if you choose “Continue with Google”, Google tells us your email address (confirmed) and your name, and nothing else. We do not receive your Google password, contacts or other data.</li>
          <li><strong>Your profile</strong> — if you add them in “My profile”: your mobile number, pravar, native village, city, address, marital status, occupation, where you work, your studies, languages, interests, a small photo and a short note about yourself. Gotra and mool come from your tree. None of it is public or searchable.</li>
          <li><strong>Newsletter</strong> — only if you subscribe: your email address, your language (English or Hindi), where you signed up on the site and when. We first send one email to check the address is yours; nothing more is sent until you press its link. Every newsletter has an unsubscribe link, and after you unsubscribe we keep only a note that you did, so you are not added again by mistake. We do not sell or share the list.</li>
          <li><strong>Invitations</strong> — if you invite relatives with the “Invite family to try PAAG” link, the link carries a short code made from your tree’s number (it cannot be turned back into your tree). When someone arrives through it and saves a tree, that tree remembers the code, so the PAAG team can count how many families came through invitations and from whom. A device also keeps a random number in its browser to count a day’s chat answers, so one phone cannot use up the free AI assistant; it is not linked to your name.</li>
          <li><strong>Phone numbers of relatives</strong> — only if you invite someone on WhatsApp. The number is used to open WhatsApp for you. It is never shown on shared view-only pages.</li>
          <li><strong>Your consent</strong> — we record that you agreed to the terms of sharing a family tree, and when.</li>
          <li><strong>Birthday reminders</strong> — only if you switch them on: that choice (on or off, and how early), the date you switched them on, and a short list of which reminders were already sent. Birth dates come from your own tree.</li>
          <li><strong>Simple usage counts</strong> — we count how often the sample tree is opened, trees are started and saved, PDFs are downloaded, share buttons are used, corrections are suggested, women are linked, owners are put in touch, and people sign in with Google. Each count is only a name and a time: no name, no tree, no IP address, no cookie.</li>
          <li><strong>Chat counts and feedback</strong> — for each chat answer we count only the kind of question that was reached or skipped, whether the chat understood, whether a typed instruction was carried out, and how often 👍 or 👎 was pressed. These counts hold no words, no name, no tree and no way to tell who you are. If you press 👎, you are asked whether to send that one exchange (your message, the chat’s answer and an optional note) to our team so we can fix it. Nothing is sent unless you press “Send it”; your tree is never part of it, but the message may contain a name if you typed one. We read it, learn from it and delete it.</li>
          <li><strong>Notes to living relatives</strong> — only if the person who built a tree sends one. We keep a small record that a note was sent for one person in that tree, when, when the link was opened, and what the relative answered (confirmed, corrected or removed). The record holds no name, no phone number and no other detail. The link itself is stored only in scrambled form.</li>
          <li><strong>Roughly where you are</strong> — the country your connection comes from, used only to suggest a sensible contribution amount. It is not stored.</li>
        </L>

        <H>Where your data is kept</H>
        <P>Saved trees, accounts and profiles are stored in a database in a data centre in Mumbai, India, and the website’s servers run in Mumbai too. The one exception is the chat assistant, described next: it sends your answers to an AI service outside India. There is a plain-language summary on the <Link href="/safety" className="underline">Data safety page</Link>.</P>

        <H>Birthday reminders</H>
        <P>Off until you switch them on in My profile. If you do, once a day we look at the living people in the family trees you belong to who have a full birth date, and email <em>you</em> (at your sign-in address) a few days before and on the day. The email contains a name and a date, and nothing else about the person. Nobody else is written to. We record that you switched reminders on, and which reminders were sent, so you are not sent the same one twice. Every email has a link that switches reminders off at once, and you can also switch them off in My profile.</P>

        <H>Stories and photos on a person</H>
        <P>People who have access to your tree (you and the helpers you invited) can add a short memory or a small photo to any person. They are shown only inside the tree, never on view-only links, PDFs or share pictures. A story about someone who is living stays hidden until that person approves it; if they have not joined, the owner of the tree can approve on their behalf, and should do so only if the person has seen it and agreed. A story about someone who has passed away is shown to the family at once. The writer and the owner can remove a story, a living person can remove stories about themselves, and anyone with access can flag one that is not right so the owner sees it. Stories are deleted when the tree is deleted.</P>

        <H>What you share is your choice</H>
        <P>When you give someone a view-only link, a PDF or a screenshot, they can keep it or pass it on. PAAG Foundation cannot control what people do with what you share, so please share only with people you trust. What you do with your own family’s information is up to you.</P>

        <H>Copying families’ information</H>
        <P>The site never offers a public list or search of people. Shared view-only pages are for people to read: copying them in bulk with a program (scraping), or collecting many families’ trees to build a database, is not allowed, and automated requests to those pages are refused and slowed down. You can also put a password on your view-only link (in Share), which hides the tree and its preview picture from anyone who does not have it. A link can always be screenshotted or forwarded by someone who has seen it, so share only with people you trust.</P>

        <H>The assistant and your answers</H>
        <P>The chat reads your answers using an AI service. To do that, your answers and the names and details already in your tree are sent to the AI provider. Photos and phone numbers are never sent. Under the provider’s current business terms, information sent this way is not used to train its models. If the AI service is unavailable, a simpler built-in reader takes over.</P>

        <H>Other services that see some of your data</H>
        <L>
          <li><strong>Database and hosting</strong> — saved trees are stored with our database provider and the site runs on a hosting provider.</li>
          <li><strong>Email delivery</strong> — your email address and the one-time code, and the birthday reminders and newsletter you ask for, pass through our email provider.</li>
          <li><strong>Village search</strong> — when you type a village name, the letters you type are sent from your browser to a public place-name search service to suggest matches.</li>
        </L>

        <H>Sharing your tree with others</H>
        <P>There are two ways to share, and they are different on purpose.</P>
        <L>
          <li><strong>Let families find each other (off until you switch it on).</strong> If you do, your tree is compared with other trees that also agreed: married women are matched, and trees with the same gotra and mool are compared to see whether the same family was entered twice. Another owner sees a preview only for a tree that looks similar to theirs, with living people by first name only. If you ask an owner to connect — or accept their request — your name and profile details are shown to that one owner, and your mobile number and email too, because you agree to that for that request. Nothing is merged or linked unless the owners confirm it. The PAAG team can also see which of these trees look alike, together with the owners’ names and contact details, so that we can write to them and offer to help; we never merge anything ourselves.</li>
          <li><strong>Invite someone to help.</strong> Invited relatives can edit your tree. Only invite people you trust. You can remove access at any time.</li>
          <li><strong>Show your tree (view-only link).</strong> Anyone who has the link can look at the tree. They cannot edit it, download it, or see phone numbers or private notes. By default, living relatives appear by first name only; their birth dates, villages and photos stay hidden, and people not recorded as having passed away are treated as living. You can choose “show full details” instead, but then everything entered about living relatives is visible to anyone who gets the link — including if it is forwarded.</li>
        </L>
        <P>When a link is pasted into WhatsApp, Facebook or similar apps, a preview picture appears. It shows the family name, the number of people and generations, and the gotra and mool — never a living person’s name. A printed QR code on a downloaded tree opens the same protected view-only page. Anyone can take a screenshot of what they can see, so please share only with people you are comfortable with.</P>

        <H>Living relatives named in someone’s tree</H>
        <P>When a person adds a living relative to a tree, they can send that relative a personal message (on WhatsApp, from their own phone). The message carries a private link. We do not send it and we never see the relative’s phone number.</P>
        <L>
          <li>The link opens a page, with no sign-in, showing what is recorded about that person: name, birth date, place, gotra and mool. They can confirm it, correct it, or ask for it to be removed.</li>
          <li>The message is an awareness note: it says no reply is needed if all is well, and that the relative can correct or remove the entry at any time with the same link. If the relative does not reply, the entry stays as the creator wrote it. We record that as “told, no reply yet”, never as “confirmed”. One gentle reminder goes to the person who built the tree after a week; the relative is not chased.</li>
          <li>If a relative asks for removal, the details are hidden at once. The card stays in the tree as “Private person” so that the family structure stays correct, but the name, nickname, birth date, place, photos, notes, stories and every other detail are deleted, and the name is also removed from other people’s notes. The person who built the tree is told that a card was made private, without the name.</li>
          <li>Copies on devices that have not yet synced, and older automatic backups, may still hold the earlier details until they are updated or deleted under our retention routine. To have a record fully removed, write to us.</li>
        </L>

        <H>Suggested corrections</H>
        <P>Anyone who opens a view-only link can tap a person and suggest a correction. What they type (what is wrong, what it should be, an optional note, and an optional name) is kept for you and your helpers until one of you applies or dismisses it. Nothing in your tree changes by itself. Please do not add phone numbers or web links to a suggestion; they are not accepted.</P>

        <H>Connecting families through married women</H>
        <P>This is off until the owner of a tree switches it on, and can be switched off any time. When on, married women in your tree are compared with married women in other trees that also switched it on, using first name, year of birth, gotra, mool and the husband’s name. Nothing is linked until someone confirms. To confirm, the person sees a short preview of the other tree — the woman, her husband, parents, brothers, sisters and children — and living people appear by first name only. Once linked, both trees show that she also appears in the other. Either side can remove the link. When a helper makes a link, the owner is told.</P>

        <H>Living relatives and children</H>
        <P>Please add details or photos of living relatives only if they are comfortable with it. If you are adding a child’s details, you are responsible for keeping them private — we suggest first name only. If someone asks you to remove their details, please do so; you can edit or remove anyone from the tree at any time.</P>

        <H>Deleting your data</H>
        <L>
          <li>On this device: use “Start over” in the builder, or clear your browser’s site data.</li>
          <li>Online tree: open <em>Share</em> and choose <em>Delete online copy</em>. This removes the tree and every person in it from our database for you and everyone you invited, and all view-only links stop working.</li>
          <li>Anything else, including your account: {contact ? <>write to <a className="underline" href={`mailto:${contact}`}>{contact}</a>.</> : "contact the person who invited you to PAAG Foundation."}</li>
        </L>

        <H>Cookies</H>
        <P>When you sign in we set one cookie that keeps you signed in. We do not use advertising cookies. The builder also keeps your draft tree and chosen style in your browser’s local storage on your device.</P>

        <H>Counting visits (Google Analytics)</H>
        <P>If, and only if, you tap “Allow” on the small banner shown on our public pages (home, About, Questions, gotra and mool pages, sample tree and this page), we use Google Analytics to count visits: which public pages are opened, roughly from which kind of link, and how many people tap Start. This uses cookies set by Google. We switch off advertising features and Google’s ad personalisation, and we never send Google your name, your email address or anything from your family tree. Pages that carry a private key in their address (shared view-only trees, invitations, your account) are reported to Google under a plain address with the key removed, and the chat and tree-building screens do not show the banner. If you tap “No thanks”, or ignore the banner, nothing is counted by Google. You can change your mind here at any time:</P>
        <ConsentChoice />

        <H>Changes</H>
        <P>If this page changes in a way that matters, we will say so here.</P>
        {contact && <P>Questions: <a className="underline" href={`mailto:${contact}`}>{contact}</a></P>}
      </div>
      <SiteFooter />
    </div>
  );
}
