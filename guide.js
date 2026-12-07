const topics = [
  {
    page: "settings",
    heading: ["Start your ledger", "প্রথমবার হিসাব শুরু"],
    steps: [
      ["Open Settings → Data & backups → Opening balances. Enter what you already have in cash, bKash, Nagad, and bank.", "Settings → ডেটা ও ব্যাকআপ → শুরুর ব্যালেন্সে গিয়ে ক্যাশ, বিকাশ, নগদ ও ব্যাংকে শুরুতে কত ছিল লেখো।"],
      ["To practice with sample entries, open Sample ledger from the same section.", "অনুশীলন করতে একই জায়গা থেকে নমুনা হিসাব খোলো।"]
    ]
  },
  {
    page: "transactions",
    heading: ["Income, spending, and transfers", "আয়, খরচ আর টাকা স্থানান্তর"],
    steps: [
      ["Tap New entry. Pick Income for money earned, Personal expenses for your own spending, or Transfer to move money between your wallets.", "নতুন হিসাব চাপো। উপার্জনের জন্য আয়, নিজের খরচের জন্য নিজের খরচ, আর নিজের ওয়ালেটের মধ্যে টাকা সরালে ট্রান্সফার বেছে নাও।"]
    ]
  },
  {
    page: "loan",
    heading: ["Money you lent or borrowed", "যে ধার দিয়েছ বা নিয়েছ"],
    steps: [
      ["Open Ledgers → Loans. Use Add money lent when someone owes you. Use Add money borrowed when you owe someone.", "খাতা → ধার খুলে দেখো। কেউ তোমার কাছ থেকে ধার নিলে ধার দেওয়া যোগ করো চাপো। তুমি ধার নিলে ধার নেওয়া যোগ করো চাপো।"],
      ["If you borrowed ৳1,000 and repaid ৳300, record both entries under the same person. The remaining debt will show ৳700.", "৳১,০০০ ধার নিয়ে ৳৩০০ ফেরত দিলে একই ব্যক্তির খাতায় দুটো হিসাব লেখো। ফেরত দিতে বাকি দেখাবে ৳৭০০।"]
    ]
  },
  {
    page: "market",
    heading: ["Groceries for someone else", "অন্যের জন্য বাজার"],
    steps: [
      ["Open Ledgers → Groceries. Record the purchase and any advance received. The ledger shows what you paid yourself and what needs to be settled.", "খাতা → বাজার খুলে বাজারের খরচ ও আগে পাওয়া টাকা লেখো। নিজের পকেট থেকে কত দিয়েছ ও কত ফেরত বাকি, খাতায় দেখাবে।"]
    ]
  },
  {
    page: "books",
    heading: ["Investments, bills, and savings", "বিনিয়োগ, বিল আর সঞ্চয়"],
    steps: [
      ["In Ledgers, record investments and update their value, set due dates for bills, or create a savings goal and record what you set aside.", "খাতা থেকে বিনিয়োগ ও তার বর্তমান মূল্য লিখতে পারো, বিলের তারিখ রাখতে পারো, আর সঞ্চয়ের লক্ষ্য বানিয়ে কত জমা রেখেছ দেখতে পারো।"]
    ]
  },
  {
    page: "report",
    heading: ["Monthly reports and backups", "মাসিক রিপোর্ট আর ব্যাকআপ"],
    steps: [
      ["Pick a month in Reports to see the chart, spending categories, and debt. Download a CSV from Reports or a full JSON backup from Settings.", "রিপোর্টে মাস বেছে গ্রাফ, খরচের খাত ও দেনা দেখো। রিপোর্ট থেকে CSV আর সেটিংস থেকে পুরো হিসাবের JSON ব্যাকআপ নামাতে পারো।"]
    ]
  },
  {
    page: "settings",
    heading: ["Account, language, and phone", "অ্যাকাউন্ট, ভাষা আর ফোনে ব্যবহার"],
    steps: [
      ["Change the language or theme in Settings. Find your SUITEKY ID under Sign-in & security.", "সেটিংসে ভাষা বা থিম বদলাও। নিরাপত্তা ও লগইনে নিজের SUITEKY আইডি পাবে।"],
      ["Open Install SUITEKY from sign-in or Settings to add the app to your phone’s home screen.", "লগইন পেজ বা সেটিংস থেকে SUITEKY ইনস্টল করো চাপলে ফোনের হোম স্ক্রিনে অ্যাপ যোগ করতে পারবে।"]
    ]
  }
];

const dialog = document.querySelector("#app-guide");
const topicsView = document.querySelector("#app-guide-topics");
const ledger = document.querySelector("#ledger-app");

document.addEventListener("click", event => {
  const control = event.target.closest("[data-guide]");
  if (!control || dialog.open) return;
  const language = document.documentElement.lang === "bn" ? 1 : 0;
  document.querySelector("#app-guide-title").textContent = ["Using SUITEKY", "SUITEKY কীভাবে ব্যবহার করবে"][language];
  document.querySelector("#app-guide-close").textContent = ["Close", "বন্ধ করো"][language];
  topicsView.innerHTML = topics.map(({ page, heading, steps }, index) => `
    <details${index === 0 ? " open" : ""}>
      <summary>${heading[language]}</summary>
      <ul>${steps.map(step => `<li>${step[language]}</li>`).join("")}</ul>
      ${ledger.hidden ? "" : `<a href="#${page}" class="button quiet small">${["Open in SUITEKY", "SUITEKY-তে খোলো"][language]}</a>`}
    </details>`).join("");
  dialog.showModal();
});
topicsView.addEventListener("click", event => {
  if (event.target.closest("a")) dialog.close();
});
