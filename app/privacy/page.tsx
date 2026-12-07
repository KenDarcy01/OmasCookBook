import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy policy" };

// Plain-English privacy policy for the website and the phone apps. Keep it in step with what the app does.
export default function Page() {
  return (
    <div className="wrap prose">
      <h1>Privacy policy</h1>
      <p className="muted">Last updated 7 December 2026</p>

      <p>
        Oma&apos;s Cookbook is a family cookbook that anyone can read. It&apos;s run by Oma&apos;s family. On Google Play the app is published for the family
        by CoachSmart, and this policy covers it there too. There are no
        adverts, no tracking and no analytics, and nothing is sold or shared for marketing.
      </p>

      <h2>Reading the recipes</h2>
      <p>
        You don&apos;t need an account to read the recipes, and we don&apos;t collect anything about you when you do. The app asks
        Supabase for the recipes and photos, and like any web server it briefly sees your device&apos;s internet address to send them.
      </p>

      <h2>What we keep</h2>
      <ul>
        <li>
          <b>Admin sign-ins.</b> Only the family members who add and change recipes (admins) have a sign-in. For them we keep their
          email address and a scrambled (hashed) copy of their password. There&apos;s no public sign-up.
        </li>
        <li>
          <b>Recipes and photos.</b> The recipes, photos of dishes and the pictures made for them. Recipes are
          public: anyone with the app or the website can read them, so admins shouldn&apos;t put private details in them.
        </li>
        <li>
          <b>A count of helper requests.</b> When an admin uses the recipe helper or the picture maker we note who asked and when, to keep a
          daily limit on costs. These notes are deleted after 30 days.
        </li>
        <li>
          <b>On your own device.</b> The app keeps recipes you&apos;ve opened, and any recipe an admin is part-way through adding, so they
          work without a signal and aren&apos;t lost. They stay on your phone or computer.
        </li>
      </ul>

      <h2>Who helps us run it</h2>
      <ul>
        <li>
          <b>Supabase</b> stores the sign-ins, recipes and photos, and runs the recipe helper and picture maker.
        </li>
        <li>
          <b>Anthropic</b> provides the AI recipe helper. When an admin taps &ldquo;Tidy it up&rdquo; or asks the helper for a recipe, what they
          typed or said, their answers to its questions, and any photo they give it (a recipe card, or a dish they want to recreate) are sent
          to this AI. It also reads a recipe to describe the finished dish for the picture maker. Recipes the helper writes from scratch are
          marked &ldquo;Recipe written by AI&rdquo;. The app asks each admin before the AI helpers are first used, and they can turn them off
          under <Link href="/account/">Account</Link>. Names, email addresses and account details are never sent.
        </li>
        <li>
          <b>Google (Gemini)</b> paints the picture of the finished dish from that description. Only the description is sent to Google, not
          your photos. Google adds an invisible SynthID watermark to these pictures.
        </li>
        <li>
          <b>GitHub Pages</b> hosts the website.
        </li>
        <li>
          <b>IMG.LY</b>: the photo studio downloads its background-removal tool from IMG.LY the first time it&apos;s used. Your photo is
          processed on your device and isn&apos;t sent to IMG.LY.
        </li>
        <li>
          <b>Speaking to the app</b> (holding the microphone button) uses your browser&apos;s or phone&apos;s own speech recognition, which may send the audio to Apple or Google to turn
          it into text, under their privacy terms.
        </li>
      </ul>
      <p>
        These services handle the data only to provide their service to us, under their own terms for business customers. We don&apos;t use
        your data to train AI models.
      </p>

      <h2>Sharing a recipe</h2>
      <p>
        The Share button hands the recipe&apos;s title and link to your phone&apos;s own share sheet. We don&apos;t see who you share it with.
      </p>

      <h2>Deleting your data</h2>
      <p>
        If you&apos;re just reading recipes there&apos;s no account and nothing to delete; removing the app clears what it saved on your
        device. Admins can delete their account any time in the app under <Link href="/account/">Account</Link> → Delete account. That removes your
        sign-in and your helper-request notes. Recipes belong to the family cookbook and stay unless they&apos;re deleted; deleting a recipe from
        its Edit page also deletes its photos. If your sign-in is also used by another of the family&apos;s
        apps, deleting your cookbook account removes your cookbook access and leaves that app alone.
      </p>

      <h2>Children</h2>
      <p>The cookbook is fine for all ages to read. It collects nothing from readers, and only adults in the family are given admin sign-ins.</p>

      <h2>Questions</h2>
      <p>
        Email <a href="mailto:privacy@omascookbook.app">privacy@omascookbook.app</a> to see, correct, download or delete anything about
        you. Ken looks after the cookbook for the family and will reply within 30 days.
      </p>
    </div>
  );
}
