/**
 * Bulk learner import with the Firebase Admin SDK (for whole-school enrolment).
 *
 * The browser import in the Principal dashboard is limited by Firebase to roughly
 * 100 new accounts per hour from one network. For a full intake, run this script
 * once from a computer instead.
 *
 * Setup (one time):
 *   1. Firebase console > Project settings > Service accounts > Generate new private key.
 *      Save the file as scripts/service-account.json. NEVER commit or share this file.
 *   2. cd functions && npm install && cd ..
 *
 * Run:
 *   node scripts/importLearners.mjs learners.csv
 *
 * The CSV header must be: fullName,email,class,gender,admissionNo,phone,boarder
 * (gender F or M; boarder Yes or No; gender, admissionNo, phone and boarder are optional)
 * "class" must match a class name created in the dashboard (for example 8A).
 * A results file learners.results.csv is written with each learner's temporary password.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '..', 'functions', 'package.json'));
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const csvPath = process.argv[2];
if (!csvPath) {
  console.error('Usage: node scripts/importLearners.mjs learners.csv');
  process.exit(1);
}

const serviceAccountPath = path.join(here, 'service-account.json');
if (!fs.existsSync(serviceAccountPath)) {
  console.error('scripts/service-account.json not found. See the instructions at the top of this file.');
  process.exit(1);
}

initializeApp({ credential: cert(JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'))) });
const auth = getAuth();
const db = getFirestore();

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const input = text.replace(/^﻿/, '');
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && input[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''));
}

function generatePassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = letters + digits;
  const bytes = crypto.randomBytes(10);
  const characters = Array.from(bytes, (value) => all[value % all.length]);
  characters[0] = letters[bytes[0] % letters.length];
  characters[9] = digits[bytes[9] % digits.length];
  return characters.join('');
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const rows = parseCsv(fs.readFileSync(csvPath, 'utf8'));
const header = rows[0].map((cell) => cell.trim().toLowerCase());
const column = (name) => header.indexOf(name);
for (const required of ['fullname', 'email', 'class']) {
  if (column(required) === -1) {
    console.error(`Missing column "${required}". Header must be: fullName,email,class,admissionNo,phone`);
    process.exit(1);
  }
}

const classesSnapshot = await db.collection('classes').get();
const classes = classesSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
const results = [['fullName', 'email', 'class', 'admissionNo', 'temporaryPassword', 'status']];

for (const cells of rows.slice(1)) {
  const fullName = (cells[column('fullname')] || '').trim();
  const email = (cells[column('email')] || '').trim().toLowerCase();
  const className = (cells[column('class')] || '').trim();
  const admissionNo = column('admissionno') >= 0 ? (cells[column('admissionno')] || '').trim() : '';
  const phone = column('phone') >= 0 ? (cells[column('phone')] || '').trim() : '';
  const genderText = column('gender') >= 0 ? (cells[column('gender')] || '').trim().toLowerCase() : '';
  const gender = ['f', 'female', 'girl'].includes(genderText) ? 'female' : ['m', 'male', 'boy'].includes(genderText) ? 'male' : '';
  const boarder = column('boarder') >= 0 ? /^(y|yes|true|1|boarder)$/i.test((cells[column('boarder')] || '').trim()) : false;
  const genderText = column('gender') >= 0 ? (cells[column('gender')] || '').trim().toLowerCase() : '';
  const gender = ['f', 'female', 'girl'].includes(genderText) ? 'female' : ['m', 'male', 'boy'].includes(genderText) ? 'male' : '';
  const boarder = column('boarder') >= 0 ? /^(y|yes|true|1|boarder)$/i.test((cells[column('boarder')] || '').trim()) : false;
  const classRecord = classes.find((item) => String(item.name).toLowerCase() === className.toLowerCase() || item.id === className);

  if (!fullName || !email || !classRecord) {
    results.push([fullName, email, className, admissionNo, '', !classRecord ? `Unknown class "${className}"` : 'Missing name or email']);
    continue;
  }

  const password = generatePassword();
  try {
    const user = await auth.createUser({ email, password, displayName: fullName });
    await auth.setCustomUserClaims(user.uid, { role: 'learner', roles: ['learner'], roleVersion: Date.now() });
    const batch = db.batch();
    batch.set(db.doc(`users/${user.uid}`), {
      uid: user.uid,
      email,
      displayName: fullName,
      phone,
      role: 'learner',
      roles: ['learner'],
      designations: [],
      gender,
      classId: classRecord.id,
      className: classRecord.name,
      admissionNo,
      createdAt: FieldValue.serverTimestamp(),
      createdByUid: 'admin-import'
    });
    batch.set(db.doc(`learners/${user.uid}`), {
      uid: user.uid,
      fullName,
      email,
      classId: classRecord.id,
      className: classRecord.name,
      grade: classRecord.grade ?? null,
      admissionNo,
      gender,
      boarder,
      lrcMember: false,
      lrcPortfolioIds: [],
      guardianUids: [],
      guardianNames: {},
      createdAt: FieldValue.serverTimestamp()
    });
    batch.set(db.collection('auditLogs').doc(), {
      type: 'account.created',
      summary: `Learner account created for ${fullName} (${email}) by bulk import`,
      details: { targetUid: user.uid, role: 'learner' },
      actorUid: 'system',
      actorName: 'Bulk import script',
      actorRole: 'system',
      createdAt: FieldValue.serverTimestamp()
    });
    await batch.commit();
    results.push([fullName, email, classRecord.name, admissionNo, password, 'Created']);
    console.log(`Created ${fullName}`);
  } catch (error) {
    results.push([fullName, email, className, admissionNo, '', error.message]);
    console.warn(`Skipped ${fullName}: ${error.message}`);
  }
}

const outputPath = csvPath.replace(/\.csv$/i, '') + '.results.csv';
fs.writeFileSync(outputPath, results.map((row) => row.map(csvCell).join(',')).join('\r\n'));
console.log(`\nDone. ${results.length - 1} rows processed. Results written to ${outputPath} — store it securely.`);
