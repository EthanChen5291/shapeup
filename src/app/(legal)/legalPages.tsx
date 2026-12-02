import Link from 'next/link';
import type { ReactNode } from 'react';

export type LegalPage = {
  title: string;
  updated: string;
  body: ReactNode;
};

export const legalPages: Record<string, LegalPage> = {
  privacy: {
    title: 'Privacy Policy',
    updated: '2026-12-01',
    body: (
      <>
        <p>
          This policy describes how ShapeUp handles account, payment, image, 3D asset, AI-processing, cookie,
          retention, and deletion data.
        </p>
        <h2>Information We Process</h2>
        <ul>
          <li>Account data from Clerk, such as login identifiers and authentication metadata.</li>
          <li>Payment workflow data handled by Stripe. ShapeUp does not store full card numbers.</li>
          <li>Face photos, scan metadata, PLY files, and SPLAT files stored in AWS S3 for the haircut visualization workflow.</li>
          <li>
            Hair-edit requests sent to an AI image model (Google Gemini) to make the edit: the face photo being edited,
            a haircut reference photo if you add one, your prompt, and structured profile/parameter data. The model is
            reached through Google directly or through fal (fal.ai), a service that runs the same model for us.
          </li>
          <li>Essential cookies or similar technologies needed for authentication, security, payments, and app operation.</li>
        </ul>
        <h2>AI Processing</h2>
        <p>
          ShapeUp currently sends hair-edit requests (including the photo being edited) and barber-summary prompts
          to Google Gemini, either through Google directly or through fal (fal.ai), which runs the same Gemini model
          for us. Google&apos;s and fal&apos;s data use, retention, and opt-out terms apply to this processing.
        </p>
        <h2>Retention And Deletion</h2>
        <p>
          We retain account records while the account is active; scan images and derived assets until the user
          deletes the account/data; and payment and security logs as required by law and fraud-prevention needs.
        </p>
        <h2>Your Rights</h2>
        <p>
          Depending on where you live, you may have rights to access, export, correct, delete, or restrict processing of
          personal information. Use <Link href="/delete-my-data">Delete my data</Link> or contact us at{' '}
          <a href="mailto:shapeup.ai@gmail.com">shapeup.ai@gmail.com</a>.
        </p>
      </>
    ),
  },
  terms: {
    title: 'Terms of Service',
    updated: '2026-06-08',
    body: (
      <>
        <p>
          These terms govern use of ShapeUp.
        </p>
        <h2>Use Of The Service</h2>
        <p>
          ShapeUp provides virtual haircut visualization and barber-spec assistance. Results are illustrative and may not
          match a real haircut outcome.
        </p>
        <h2>Accounts, Credits, And Payments</h2>
        <p>
          Users are responsible for account security. Paid credits are processed through Stripe and used for AI/ML
          generation workflows. Refunds are handled on a case-by-case basis; contact us to request a refund.
        </p>
        <h2>Acceptable Use</h2>
        <p>
          Use must comply with the <Link href="/acceptable-use">Acceptable Use Policy</Link>. Do not upload content you
          do not have rights or consent to use.
        </p>
        <h2>Disclaimers And Liability</h2>
        <p>
          ShapeUp provides its service as-is. We are not liable for haircut outcomes or losses arising from use of
          the service.
        </p>
      </>
    ),
  },
  accessibility: {
    title: 'Accessibility Statement',
    updated: '2026-06-08',
    body: (
      <>
        <p>
          ShapeUp targets WCAG 2.1 AA accessibility.
        </p>
        <h2>Current Commitments</h2>
        <ul>
          <li>Support semantic landmarks, keyboard navigation, visible focus states, and reduced-motion preferences.</li>
          <li>Provide text alternatives for meaningful images and hide decorative imagery from assistive technology.</li>
          <li>Review color contrast, including lime-on-white usages flagged for design approval.</li>
        </ul>
        <h2>Report An Issue</h2>
        <p>
          Contact us at <a href="mailto:shapeup.ai@gmail.com">shapeup.ai@gmail.com</a> with the page URL,
          assistive technology used, browser, and a brief description of the issue.
        </p>
      </>
    ),
  },
  'acceptable-use': {
    title: 'Acceptable Use Policy',
    updated: '2026-06-08',
    body: (
      <>
        <p>This policy describes prohibited abuse patterns for ShapeUp.</p>
        <h2>Do Not Use ShapeUp To</h2>
        <ul>
          <li>Upload images of another person without permission.</li>
          <li>Attempt to impersonate ShapeUp staff, support, moderators, or official accounts.</li>
          <li>Create profane, hateful, harassing, or abusive usernames or prompts.</li>
          <li>Probe, scrape, overload, reverse engineer, or bypass payment, rate limit, or consent controls.</li>
          <li>Submit illegal, exploitative, or non-consensual content.</li>
        </ul>
        <h2>Enforcement</h2>
        <p>
          ShapeUp may reject inputs, rate limit requests, suspend accounts, remove data, or block access where abuse is
          detected. To appeal an enforcement action, contact us at{' '}
          <a href="mailto:shapeup.ai@gmail.com">shapeup.ai@gmail.com</a>.
        </p>
      </>
    ),
  },
  cookies: {
    title: 'Cookie And Tracking Notice',
    updated: '2026-06-08',
    body: (
      <>
        <p>
          ShapeUp currently uses essential technologies for authentication, security, payments, and app operation. No
          non-essential analytics cookie banner was added because no non-essential analytics/tracking integration was
          found in source during this pass.
        </p>
        <h2>Essential Technologies</h2>
        <ul>
          <li>Clerk authentication session cookies or tokens.</li>
          <li>Stripe checkout/payment security flows.</li>
          <li>Convex real-time connection state needed for the app.</li>
        </ul>
        <h2>Future Non-Essential Tracking</h2>
        <p>
          If analytics, ads, or non-essential tracking are added later, ShapeUp will add an opt-in consent mechanism
          before those tools run.
        </p>
      </>
    ),
  },
  'biometric-notice': {
    title: 'Biometric Data Notice And Consent',
    updated: '2026-12-01',
    body: (
      <>
        <p>
          ShapeUp processes face photos and derived 3D meshes such as PLY and SPLAT files to generate virtual haircut
          previews. These may be considered biometric identifiers or biometric information in some jurisdictions.
        </p>
        <h2>Purpose</h2>
        <p>
          We use face photos and derived geometry only to create, store, render, and refine your haircut visualization.
        </p>
        <h2>Checking Edits Still Look Like You</h2>
        <p>
          When you edit a haircut, we compare the new photo with your original before building the 3D preview. To do
          this, we briefly turn each face into a list of numbers, compare the two lists, and keep only the match score.
          The numbers are deleted right after. We never use this to identify you or to look you up.
        </p>
        <h2>Who Processes Your Photos</h2>
        <p>
          To make a haircut edit, the face photo you are editing (and a haircut reference photo, if you add one) is
          sent to an AI image model, Google Gemini. We reach that model through Google directly or through fal
          (fal.ai), a service that runs the same model for us. Face photos and 3D files are stored in AWS S3. We send
          face photos to these providers only to produce your haircut preview, and their own terms apply to how they
          handle them.
        </p>
        <h2>Consent</h2>
        <p>
          Before the first scan or upload, ShapeUp asks for explicit opt-in consent and records that consent in Convex.
          Upload and FaceLift processing routes reject requests when consent is not recorded.
        </p>
        <h2>Retention And Destruction</h2>
        <p>
          We delete face photos, PLY files, SPLAT files, scan sessions, and project assets when you request deletion
          or after two years, whichever occurs first, unless law requires a different period.
        </p>
        <h2>No Sale Of Biometric Data</h2>
        <p>ShapeUp does not sell biometric data.</p>
        <h2>Delete Your Data</h2>
        <p>
          You can request deletion at <Link href="/delete-my-data">Delete my data</Link>.
        </p>
      </>
    ),
  },
};

export const legalSlugs = Object.keys(legalPages);
