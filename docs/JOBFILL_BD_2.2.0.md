# JobFill BD 2.2.0

## আপডেট ও আগের তথ্য

১. খোলা প্রোফাইলে কোনো পরিবর্তন থাকলে সেভ করুন। একই ফোল্ডার থেকে লোড করা এক্সটেনশন আপডেট করতে `chrome://extensions` থেকে **JobFill BD → Reload** চাপুন। আনইনস্টল করলে এই ব্রাউজারের লোকাল তথ্য মুছে যাবে।

২. **Sign in & Backup** থেকে Google অথবা যাচাই করা ইমেইল অ্যাকাউন্টে সাইন ইন করুন। ব্যাকআপ চালু করার সময় অন্তত ১২ অক্ষরের পাসফ্রেজ আলাদা নিরাপদ জায়গায় রাখুন। একই অ্যাকাউন্টে সংরক্ষিত সব প্রার্থীর তথ্য একসঙ্গে ব্যাকআপ হয়। আলাদা ব্যবহারকারীর জন্য আলাদা ব্রাউজার প্রোফাইল ব্যবহার করুন।

৩. ছবি, স্বাক্ষর, সনদ, অন্যান্য ফাইল ও সেভ করা সিভির জন্য **Include encrypted files and CVs** অথবা **Back up files & CVs** বেছে নিন। **Check backup** চাপলে Firestore থেকে ডেটা পড়ে লোকাল তথ্যের সঙ্গে মেলায় এবং এনক্রিপ্ট করা ডেটার আকার দেখায়। এই হিসাবে Firestore মেটাডেটা বা ইনডেক্সের খরচ নেই।

৪. নতুন ডিভাইসে বা পুনরায় ইনস্টলের পর **Sign in to restore** থেকে একই অ্যাকাউন্ট এবং আগের ব্যাকআপ পাসফ্রেজ ব্যবহার করুন। পাসফ্রেজ হারালে শুধু ইমেইল পাসওয়ার্ড বদলে ব্যাকআপ খোলা যাবে না। ফাইল ব্যাকআপ বদলানোর আগে সব ডিভাইসে ২.২.০ বা পরবর্তী সংস্করণ ব্যবহার করুন। প্রথমবার ফাইল বদলালে পুরোনো আর্কাইভ নতুন ফরম্যাটে রূপান্তর হয়। এরপর কেবল পরিবর্তিত ফাইলের অংশ এবং হালনাগাদ প্রোফাইল আপলোড হয়।

৫. আগের কোনো আবেদন, বুকমার্ক, ভিজিট বা ক্যালেন্ডার এন্ট্রিতে প্রার্থীর পরিচয় না থাকলে **আবেদন ট্র্যাকার → পুরোনো রেকর্ডের প্রার্থী বেছে নিন** খুলুন। হেডারে সঠিক প্রার্থী নির্বাচন করে প্রতিটি রেকর্ড মিলিয়ে যোগ করুন। এগুলো এবং পাসওয়ার্ড ভল্ট লোকালেই থাকে।

## আবেদন করার সময়

- ড্যাশবোর্ডে সক্রিয় প্রার্থীর সারাংশ, ফলাফলের স্কেল, ভুল বা অসম্পূর্ণ তথ্য এবং প্রাসঙ্গিক চাকরির বিজ্ঞপ্তি দেখুন। ফোন ও ইমেইল শুরুতে লুকানো থাকে।
- বিজ্ঞপ্তির শিক্ষাগত যোগ্যতা মিললে সর্বোচ্চ তিনটি প্রস্তাব দেখা যায়। প্রকাশিত বিজ্ঞপ্তিতে বয়স, অভিজ্ঞতা ও অন্য শর্ত মিলিয়ে নিন। **Tailor CV** দিয়ে প্রোফাইলে থাকা প্রাসঙ্গিক দক্ষতাগুলো আগে এনে নতুন খসড়া বানানো যায়।
- ট্র্যাকার ও ক্যালেন্ডার থেকে আবেদন, বাকি ফি ও পরীক্ষার সময় দেখুন। মিল পাওয়া অফিসিয়াল প্রবেশপত্র ও ফলাফলের নোটিশও দেখানো হয়। সক্রিয় প্রার্থীর রিমাইন্ডার নোটিফিকেশন সেটিংস অনুসরণ করে।
- Teletalk-এ GPA বা CGPA স্কেলের পাশের সংখ্যাটি, পরিচয়পত্রের বিকল্প, কোটা ও বিভাগীয় অবস্থা পর্যালোচনা করুন। বিশেষ কোটা নিশ্চিত করুন। CAPTCHA এবং চূড়ান্ত সাবমিশন নিজের হাতে সম্পন্ন করুন।

## Build and verification

Run these commands from the repository root with Node.js and npm installed.

```sh
npm ci
npm run typecheck
npm run lint
npm test -- --maxWorkers=3
npm run build
```

Load `dist/` as an unpacked extension. Without Firebase configuration the build runs locally. To build the backup-enabled version, create a gitignored `.env.local` before building.

```dotenv
VITE_JOBFILL_FIREBASE_API_KEY=<Firebase web app API key>
VITE_JOBFILL_AUTH_EXTENSION_IDS=<comma-separated approved Chrome or Edge extension IDs>
```

Use only the web app configuration for the selected Firebase project. Never put a service account or private key into a client build. The sign-in site reads the extension ID list at build time and otherwise uses the existing development ID. An unpacked extension ID can vary with its installation path. Build the site separately with `npm run build:firebase-auth`. Test the approved ID and an unapproved ID before deploying the site. Building does not change the hosted site, Firestore rules, providers or billing. When integrating with an existing project, preserve its unrelated Firestore rules.

Google sign-in and verified email accounts are supported in configured unpacked builds. Facebook and phone SMS are off by default. Each requires provider setup and a separate build flag. Clean Chrome and Edge store builds keep Firebase disabled. The tests use synthetic records and mocked Firebase storage. A live account restore must be checked separately before discarding local data.
