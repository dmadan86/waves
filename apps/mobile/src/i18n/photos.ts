/**
 * Copy for a group's Photos tab (A88, docs/group-photos.md): the grid, the
 * viewer and adding. Tamil and Arabic reuse the English until their
 * translation pass.
 */

import type { PluralForms } from './index';

export interface PhotosStrings {
  /** The tab pill. */
  tab: string;
  filters: {
    all: string;
    bills: string;
    /** Group photos that are on no bill: "Trip photos" in a trip. */
    tripPhotos: string;
    groupPhotos: string;
    mine: string;
  };
  /** {label} {n}, a chip's spoken name with its count. */
  chipA11y: string;
  /** {n} pictures in this group. */
  groupCount: PluralForms;
  /** {used} {cap} */
  storageOf: string;
  storageNear: string;
  storageFullShort: string;
  storageA11y: string;
  /** Group settings row that opens storage. */
  storageRow: string;
  /** "{day}", heading a day; the count is said beside it. */
  dayCount: PluralForms;
  undated: string;
  /** Tile spoken names. {day} */
  tilePhoto: string;
  tileDocument: string;
  /** {amount} */
  tileBill: string;
  tilePrivate: string;
  tileUploading: string;
  tileWaiting: string;
  tileFailed: string;
  document: string;
  emptyTitle: string;
  emptyBody: string;
  add: string;
  scanBill: string;
  fullTitle: string;
  fullBody: string;
  freeUp: string;
  upgrade: string;
  storageFullButton: string;
  // Add sheet
  addTitle: string;
  takePhoto: string;
  takePhotoSub: string;
  fromGallery: string;
  /** {n} */
  fromGallerySub: string;
  addDocument: string;
  addDocumentSub: string;
  scanBillSub: string;
  optional: string;
  linkToBill: string;
  linkToBillSub: string;
  none: string;
  /** {n} bills */
  billsChosen: PluralForms;
  privacyNote: string;
  /** {left} */
  storageLeft: string;
  /** {n} were left out. */
  leftOut: PluralForms;
  addFailed: string;
  documentTooBig: string;
  documentWrongType: string;
  retryUpload: string;
  discardUpload: string;
  uploadOptions: string;
  // Viewer
  /** {n} {total} */
  position: string;
  /** {name} */
  addedBy: string;
  addedByYou: string;
  someone: string;
  kindBill: string;
  kindPhoto: string;
  kindDocument: string;
  captionPlaceholder: string;
  addCaption: string;
  editCaption: string;
  saveCaption: string;
  captionFailed: string;
  billsHeading: string;
  notLinked: string;
  /** {name} paid */
  paidBy: string;
  youPaid: string;
  /** {amount}, your share. */
  yourShare: string;
  openBill: string;
  bills: string;
  replace: string;
  share: string;
  download: string;
  delete: string;
  openDocument: string;
  documentFailed: string;
  shareFailed: string;
  info: string;
  hideInfo: string;
  zoomHint: string;
  // Link picker
  linkTitle: string;
  linkBody: string;
  searchBills: string;
  /** {day} */
  sameDay: string;
  recent: string;
  noBills: string;
  /** {n} */
  linkCount: PluralForms;
  unlinkAll: string;
  linkFailed: string;
  linkUnchanged: string;
  // Delete
  deleteTitle: string;
  /** {group} {size} */
  deleteBody: string;
  /** {group} */
  deleteBodyNoSize: string;
  /** {bills} */
  deleteBillNote: string;
  keep: string;
  deleteFailed: string;
  replaceFailed: string;
  notFound: string;
}

export const photosEn: PhotosStrings = {
  tab: 'Photos',
  filters: {
    all: 'All',
    bills: 'Bills',
    tripPhotos: 'Trip photos',
    groupPhotos: 'Group photos',
    mine: 'Mine',
  },
  chipA11y: '{label}, {n}',
  groupCount: { one: '{n} picture in this group', other: '{n} pictures in this group' },
  storageOf: '{used} of {cap}',
  storageRow: 'Storage',
  storageNear: 'Your storage is almost full',
  storageFullShort: 'Full',
  storageA11y: 'Your storage. Opens storage settings',
  dayCount: { one: '{n} picture', other: '{n} pictures' },
  undated: 'No date',
  tilePhoto: 'Photo, {day}',
  tileDocument: 'Document, {day}',
  tileBill: 'on a bill of {amount}',
  tilePrivate: 'only the people on the bill can see it',
  tileUploading: 'Uploading',
  tileWaiting: 'Waiting',
  tileFailed: 'Not sent',
  document: 'PDF',
  emptyTitle: 'No photos yet',
  emptyBody: 'Bill photos and anything else the group wants to keep land here, in one place.',
  add: 'Add photos',
  scanBill: 'Scan a bill',
  fullTitle: 'Your storage is full',
  fullBody:
    'You can still see, download and share everything here. To add more, free up space or upgrade. Other members can keep adding with their own space.',
  freeUp: 'Free up space',
  upgrade: 'Upgrade',
  storageFullButton: 'Storage full',
  addTitle: 'Add photos',
  takePhoto: 'Take a photo',
  takePhotoSub: 'Opens the camera',
  fromGallery: 'Choose from gallery',
  fromGallerySub: 'Up to {n} at a time',
  addDocument: 'Add a PDF',
  addDocumentSub: 'A bill or a booking, as a document',
  scanBillSub: 'Reads the total and starts an expense',
  optional: 'Optional',
  linkToBill: 'Link to a bill',
  linkToBillSub: 'Applies to everything you add now',
  none: 'None',
  billsChosen: { one: '{n} bill', other: '{n} bills' },
  privacyNote:
    'Location and camera details are removed before upload. Everyone in the group can see what you add.',
  storageLeft: 'About {left} of your storage is left.',
  leftOut: {
    one: "{n} didn't fit in your storage and was left out.",
    other: "{n} didn't fit in your storage and were left out.",
  },
  addFailed: "Couldn't add that. Try again.",
  documentTooBig: 'That file is too big. A document can be up to 12 MB.',
  documentWrongType: 'Only PDF documents can be added here.',
  retryUpload: 'Try again',
  discardUpload: 'Discard',
  uploadOptions: 'This one was not sent',
  position: '{n} of {total}',
  addedBy: 'Added by {name}',
  addedByYou: 'Added by you',
  someone: 'Someone',
  kindBill: 'Bill photo',
  kindPhoto: 'Photo',
  kindDocument: 'Document',
  captionPlaceholder: 'Write a caption',
  addCaption: 'Add a caption',
  editCaption: 'Edit caption',
  saveCaption: 'Save',
  captionFailed: "Couldn't save the caption. Try again.",
  billsHeading: 'Bills',
  notLinked: 'Not on a bill yet. Link it to one',
  paidBy: '{name} paid',
  youPaid: 'You paid',
  yourShare: 'Your share {amount}',
  openBill: 'Open',
  bills: 'Bills',
  replace: 'Replace',
  share: 'Share',
  download: 'Download',
  delete: 'Delete',
  openDocument: 'Open document',
  documentFailed: "Couldn't open the document. Try again.",
  shareFailed: "Couldn't share that. Try again.",
  info: 'Show details',
  hideInfo: 'Hide details',
  zoomHint: 'Pinch or double-tap to zoom',
  linkTitle: 'Link to bills',
  linkBody: 'Tick one or more. The photo shows up on each bill for everyone in the group.',
  searchBills: 'Search bills or amounts',
  sameDay: 'Same day · {day}',
  recent: 'Recent',
  noBills: 'No bills match.',
  linkCount: { zero: 'Keep on no bill', one: 'Link to {n} bill', other: 'Link to {n} bills' },
  unlinkAll: 'Take off every bill',
  linkFailed: "Couldn't change the bills. Try again.",
  linkUnchanged: 'Done',
  deleteTitle: 'Delete this photo?',
  deleteBody:
    'It is removed for everyone in {group} and frees {size} of your storage. This cannot be undone.',
  deleteBodyNoSize: 'It is removed for everyone in {group}. This cannot be undone.',
  deleteBillNote:
    'This is the photo for {bills}. The bill, its amount and its split stay as they are; it will just have no photo.',
  keep: 'Keep',
  deleteFailed: "Couldn't delete that. Try again.",
  replaceFailed: "Couldn't replace that. Try again.",
  notFound: 'This photo is no longer here.',
};

export const photosHi: PhotosStrings = {
  tab: 'फ़ोटो',
  filters: {
    all: 'सभी',
    bills: 'बिल',
    tripPhotos: 'यात्रा की फ़ोटो',
    groupPhotos: 'ग्रुप फ़ोटो',
    mine: 'मेरी',
  },
  chipA11y: '{label}, {n}',
  groupCount: {
    one: 'इस ग्रुप में {n} तस्वीर',
    other: 'इस ग्रुप में {n} तस्वीरें',
  },
  storageOf: '{cap} में से {used}',
  storageRow: 'स्टोरेज',
  storageNear: 'आपका स्टोरेज लगभग भर गया है',
  storageFullShort: 'भर गया',
  storageA11y: 'आपका स्टोरेज। स्टोरेज सेटिंग्स खोलता है',
  dayCount: {
    one: '{n} तस्वीर',
    other: '{n} तस्वीरें',
  },
  undated: 'कोई तारीख नहीं',
  tilePhoto: 'फ़ोटो, {day}',
  tileDocument: 'दस्तावेज़, {day}',
  tileBill: '{amount} के बिल पर',
  tilePrivate: 'सिर्फ़ बिल में शामिल लोग देख सकते हैं',
  tileUploading: 'अपलोड हो रहा है',
  tileWaiting: 'इंतज़ार में',
  tileFailed: 'नहीं भेजा गया',
  document: 'PDF',
  emptyTitle: 'अभी कोई फ़ोटो नहीं',
  emptyBody: 'बिल की फ़ोटो और ग्रुप जो भी सहेजना चाहे, सब यहाँ एक जगह दिखेगा।',
  add: 'फ़ोटो जोड़ें',
  scanBill: 'बिल स्कैन करें',
  fullTitle: 'आपका स्टोरेज भर गया है',
  fullBody:
    'आप अब भी यहाँ सब कुछ देख, डाउनलोड और साझा कर सकते हैं। और जोड़ने के लिए जगह खाली करें या अपग्रेड करें। बाकी सदस्य अपनी जगह से जोड़ते रह सकते हैं।',
  freeUp: 'जगह खाली करें',
  upgrade: 'अपग्रेड करें',
  storageFullButton: 'स्टोरेज भर गया',
  addTitle: 'फ़ोटो जोड़ें',
  takePhoto: 'फ़ोटो खींचें',
  takePhotoSub: 'कैमरा खुलता है',
  fromGallery: 'गैलरी से चुनें',
  fromGallerySub: 'एक बार में {n} तक',
  addDocument: 'PDF जोड़ें',
  addDocumentSub: 'दस्तावेज़ के रूप में कोई बिल या बुकिंग',
  scanBillSub: 'कुल रकम पढ़कर खर्च शुरू करता है',
  optional: 'वैकल्पिक',
  linkToBill: 'किसी बिल से जोड़ें',
  linkToBillSub: 'अभी जो भी जोड़ेंगे, उस सब पर लागू',
  none: 'कोई नहीं',
  billsChosen: {
    one: '{n} बिल',
    other: '{n} बिल',
  },
  privacyNote:
    'अपलोड से पहले लोकेशन और कैमरा की जानकारी हटा दी जाती है। आप जो जोड़ते हैं, ग्रुप में सभी देख सकते हैं।',
  storageLeft: 'आपका लगभग {left} स्टोरेज बाकी है।',
  leftOut: {
    one: '{n} आपके स्टोरेज में नहीं समाई और छोड़ दी गई।',
    other: '{n} आपके स्टोरेज में नहीं समाईं और छोड़ दी गईं।',
  },
  addFailed: 'जोड़ा नहीं जा सका। फिर कोशिश करें।',
  documentTooBig: 'यह फ़ाइल बहुत बड़ी है। दस्तावेज़ 12 MB तक का हो सकता है।',
  documentWrongType: 'यहाँ सिर्फ़ PDF दस्तावेज़ जोड़े जा सकते हैं।',
  retryUpload: 'फिर कोशिश करें',
  discardUpload: 'हटाएँ',
  uploadOptions: 'यह नहीं भेजी गई',
  position: '{total} में से {n}',
  addedBy: '{name} ने जोड़ा',
  addedByYou: 'आपने जोड़ा',
  someone: 'कोई',
  kindBill: 'बिल की फ़ोटो',
  kindPhoto: 'फ़ोटो',
  kindDocument: 'दस्तावेज़',
  captionPlaceholder: 'कैप्शन लिखें',
  addCaption: 'कैप्शन जोड़ें',
  editCaption: 'कैप्शन बदलें',
  saveCaption: 'सहेजें',
  captionFailed: 'कैप्शन सेव नहीं हो सका। फिर कोशिश करें।',
  billsHeading: 'बिल',
  notLinked: 'अभी किसी बिल पर नहीं। किसी बिल से जोड़ें',
  paidBy: '{name} ने भुगतान किया',
  youPaid: 'आपने भुगतान किया',
  yourShare: 'आपका हिस्सा {amount}',
  openBill: 'खोलें',
  bills: 'बिल',
  replace: 'बदलें',
  share: 'साझा करें',
  download: 'डाउनलोड करें',
  delete: 'हटाएँ',
  openDocument: 'दस्तावेज़ खोलें',
  documentFailed: 'दस्तावेज़ नहीं खुल सका। फिर कोशिश करें।',
  shareFailed: 'साझा नहीं हो सका। फिर कोशिश करें।',
  info: 'जानकारी दिखाएँ',
  hideInfo: 'जानकारी छिपाएँ',
  zoomHint: 'ज़ूम के लिए पिंच करें या दो बार टैप करें',
  linkTitle: 'बिल से जोड़ें',
  linkBody: 'एक या ज़्यादा चुनें। फ़ोटो ग्रुप के सभी लोगों को हर चुने हुए बिल पर दिखेगी।',
  searchBills: 'बिल या रकम खोजें',
  sameDay: 'उसी दिन · {day}',
  recent: 'हाल के',
  noBills: 'कोई बिल नहीं मिला।',
  linkCount: {
    zero: 'किसी बिल पर न रखें',
    one: '{n} बिल से जोड़ें',
    other: '{n} बिलों से जोड़ें',
  },
  unlinkAll: 'सभी बिलों से हटाएँ',
  linkFailed: 'बिल बदले नहीं जा सके। फिर कोशिश करें।',
  linkUnchanged: 'हो गया',
  deleteTitle: 'यह फ़ोटो हटाएँ?',
  deleteBody:
    'यह {group} में सभी के लिए हट जाएगी और आपका {size} स्टोरेज खाली होगा। इसे वापस नहीं लाया जा सकता।',
  deleteBodyNoSize: 'यह {group} में सभी के लिए हट जाएगी। इसे वापस नहीं लाया जा सकता।',
  deleteBillNote:
    'यह {bills} की फ़ोटो है। बिल, उसकी रकम और बँटवारा वैसे ही रहेंगे; बस उस पर कोई फ़ोटो नहीं रहेगी।',
  keep: 'रहने दें',
  deleteFailed: 'हटाया नहीं जा सका। फिर कोशिश करें।',
  replaceFailed: 'बदला नहीं जा सका। फिर कोशिश करें।',
  notFound: 'यह फ़ोटो अब यहाँ नहीं है।',
};
