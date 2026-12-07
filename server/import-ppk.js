import { sql, isNeonConfigured, ensureNeonTables } from './db.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ppkData = [
  {
    class_name: 'PPK-KelasA',
    description: 'Pengembangan Platform Khusus - Kelas A',
    groups: [
      {
        name: 'Kelompok 1',
        topic: 'Lab A1',
        members: [
          { nim: '24060124130096', name: 'Muhammad Izzat Fauzan Putra Arya' },
          { nim: '24060124130069', name: 'Muhammad Fikri' },
          { nim: '2406012414019', name: 'Muhammad Lutfi Febriansyah' },
          { nim: '24060124120004', name: 'Kayla Febrina Laura Ayu' },
          { nim: '24060124140196', name: 'Saburo Rafqi Hidayat' },
        ],
      },
      {
        name: 'Kelompok 2',
        topic: 'Lab A2',
        members: [
          { nim: '24060124130070', name: 'Biyani Andarisky Maratia' },
          { nim: '24060124140162', name: 'Galvin Shalahudin Mumtaz' },
          { nim: '24060124120047', name: 'Husein Avicenna' },
          { nim: '24060124130074', name: 'Kiyoshi Akila Tira' },
          { nim: '24060124120040', name: 'Ovilia Suci Ramadhani' },
        ],
      },
      {
        name: 'Kelompok 3',
        topic: 'Lab A2',
        members: [
          { nim: '24060124120012', name: 'Felicia Evelina' },
          { nim: '24060124140171', name: 'Ghatfan Muhammad Atiwiar' },
          { nim: '24060122130075', name: 'Reva Yasmin Naufalia' },
          { nim: '24060124140178', name: 'Raihan Lazuardi' },
        ],
      },
      {
        name: 'Kelompok 4',
        topic: 'Lab A2',
        members: [
          { nim: '24060124130103', name: "Dzaki Fathul 'Alim Cahyo" },
          { nim: '24060124120026', name: 'Gregorius Septiano Ariadi' },
          { nim: '24060124130059', name: 'Dian Aulya Dewiyani' },
          { nim: '24060124140151', name: 'Akmal Dzaki Rahmatullah' },
        ],
      },
      {
        name: 'Kelompok 5',
        topic: 'Lab A2',
        members: [
          { nim: '24060124130079', name: 'Haikal Rafli Sembiring' },
          { nim: '24060124140129', name: 'Revanska Muhammad Athallah' },
          { nim: '24060124120015', name: 'Wahyu Eko Setyo Pribowo' },
          { nim: '24060123140159', name: 'Gading Arsana Rachman' },
        ],
      },
      {
        name: 'Kelompok 6',
        topic: 'Lab A1',
        members: [
          { nim: '24060124120027', name: 'Muhammad Nauval Fadli' },
          { nim: '24060124140157', name: 'Reynaldi Bertinus Hutagaol' },
          { nim: '24060124140193', name: 'Mohammad Banyuputra Eka Pramudhita' },
          { nim: '24060124130054', name: 'Raffie Aditya Akbar' },
        ],
      },
      {
        name: 'Kelompok 7',
        topic: 'Lab A1',
        members: [
          { nim: '24060124140127', name: 'Axel Anggian Hamonangan Purba' },
          { nim: '24060124130063', name: 'Akbar Mukti Wibowo' },
          { nim: '24060124120005', name: 'Dian Berlian Hutasoit' },
          { nim: '24060124130107', name: 'Muhammad Firdaus Argifari' },
        ],
      },
      {
        name: 'Kelompok 8',
        topic: 'Lab A2',
        members: [
          { nim: '24060124140176', name: 'APRILLIA ABEL CLEODORA' },
          { nim: '24060124120034', name: 'DIAH MAULIDA PRATIWI' },
          { nim: '24060124140134', name: 'WAHYU AJI GUMELAR TRI NUGROHO' },
          { nim: '24060124120009', name: 'ARSY THARIQ MUNAWAR' },
        ],
      },
      {
        name: 'Kelompok 9',
        topic: 'Lab A2',
        members: [
          { nim: '24060124140154', name: 'Syahrafi Ahmad Pradika' },
          { nim: '24060124130072', name: 'Ali Maskan Ferry Purwanto' },
          { nim: '24060124130117', name: 'Muhammad Rofad Hamdani' },
        ],
      },
      {
        name: 'Kelompok 11',
        topic: 'Lab A1',
        members: [
          { nim: '24060124140206', name: 'Aufaarel Nabiil Aryadh Mecca' },
          { nim: '24060124120036', name: 'Marchella Arkhina Ratunesia' },
          { nim: '24060124140126', name: 'Rafa Azlan' },
          { nim: '24060124140172', name: 'Syair Adharian' },
        ],
      },
      {
        name: 'Kelompok 12',
        topic: 'Lab A1',
        members: [
          { nim: '24060124130112', name: 'Marco Falias Pangkado' },
          { nim: '24060124130085', name: 'Raffa Putra Nugroho' },
          { nim: '24060124120023', name: "Haydar Rafi' Sultansyah" },
          { nim: '24060124120033', name: 'Shalom Kurniawan' },
        ],
      },
    ],
  },
  {
    class_name: 'PPK-KelasB',
    description: 'Pengembangan Platform Khusus - Kelas B',
    groups: [
      {
        name: 'Kelompok 1',
        topic: 'Lab B1',
        members: [
          { nim: '24060124140165', name: 'Dinda Isyariani' },
          { nim: '24060124130065', name: 'Elza Khoirisma Carrynda' },
          { nim: '24060124140169', name: 'Fadhil Yaafi Widodo' },
          { nim: '24060124120051', name: 'Caesar Ferdiana Suwandi' },
        ],
      },
      {
        name: 'Kelompok 2',
        topic: 'Lab B1',
        members: [
          { nim: '24060124120043', name: 'Syifa Aeni Mudrikah' },
          { nim: '24060124140155', name: 'Revalina Salwa Aliya W. P.' },
          { nim: '24060124140190', name: 'Mohammad Andhika Ramadhan' },
          { nim: '24060124140128', name: 'Ida Bagus Ngurah Yudistira Kemenuh' },
        ],
      },
      {
        name: 'Kelompok 3',
        topic: 'Lab B1',
        members: [
          { nim: '24060124120008', name: 'Amelia Aristianti' },
          { nim: '24060124120001', name: 'Rizky Saefirdaus' },
          { nim: '24060124130122', name: 'Ridho Tri Saputra' },
          { nim: '24060124120020', name: 'Raffi Arditama' },
        ],
      },
      {
        name: 'Kelompok 4',
        topic: 'Lab B1',
        members: [
          { nim: '24060124130058', name: 'Muhammad Abhista Pratama Sava' },
          { nim: '24060124130115', name: 'Rafif Setya Imaduddin' },
          { nim: '24060124130057', name: 'Naufal Akbar Nugroho' },
          { nim: '24060124130106', name: 'Shofwan Fikrul Huda' },
        ],
      },
      {
        name: 'Kelompok 5',
        topic: 'Lab B1',
        members: [
          { nim: '24060124120042', name: 'Akmal Kafli Anan' },
          { nim: '24060124140124', name: 'Aqiatillah Rezi Zhafran' },
          { nim: '24060124170001', name: 'Damar Ilham Adhitama' },
          { nim: '24060124140207', name: 'Hadrian Shandhy Yudha' },
          { nim: '24060124140170', name: 'Naufal Rayan Attallah' },
        ],
      },
      {
        name: 'Kelompok 7',
        topic: 'Lab B2',
        members: [
          { nim: '24060124130119', name: 'Hasta Putra Wildantara' },
          { nim: '24060124120039', name: 'Izzatu Khoirul Fata' },
          { nim: '24060124120044', name: 'Jordan Tenggara' },
          { nim: '24060124130083', name: 'Maulana Ghazzam Adil Al Faiq' },
          { nim: 'hanif-ihsanul-huda', name: 'Hanif Ihsanul Huda' },
        ],
      },
      {
        name: 'Kelompok 8',
        topic: 'Lab B2',
        members: [
          { nim: '24060124140200', name: 'Muhammad Zaidaan Ardiyansyah' },
          { nim: '24060124120037', name: 'Muhammad Fahri' },
          { nim: '24060124140158', name: 'Nayla Husna' },
          { nim: '24060124140191', name: 'Arga Yura Danendra' },
        ],
      },
      {
        name: 'Kelompok 9',
        topic: 'Lab B2',
        members: [
          { nim: '24060124120030', name: 'An Al Rivaldi' },
          { nim: '24060124130053', name: 'Anintya Abhi Wiryateja' },
          { nim: '24060124130101', name: 'Galang Bintang Ramadhan' },
        ],
      },
      {
        name: 'Kelompok 10',
        topic: 'Lab B2',
        members: [
          { nim: '24060124120041', name: 'Nawaal Hanif Mumtaz Ariye' },
          { nim: '24060124140179', name: 'Adam Mulya Rasyid' },
          { nim: '24060124120028', name: 'Imam Alfarezel' },
          { nim: '24060124140202', name: 'Ikrar Maheswara Rabbani Wibowo' },
        ],
      },
      {
        name: 'Kelompok 11',
        topic: 'Lab B2',
        members: [
          { nim: '24060124110142', name: 'Muchammad Yuda Tri Ananda' },
          { nim: '24060124120045', name: 'Agil Yudis Wibawa' },
          { nim: '24060124140164', name: 'Muhammad Hafidh Zufar Dewantara' },
          { nim: '24060124120048', name: 'Daniel Lamganda Tua Gultom' },
        ],
      },
      {
        name: 'Kelompok 12',
        topic: 'Lab B2',
        members: [
          { nim: '24060124140131', name: 'Harits Permana' },
          { nim: '24060124140163', name: 'Djuan Setyo Jati' },
          { nim: '24060124120018', name: 'Putri Elizabeth Simanjuntak' },
          { nim: '24060124120031', name: 'Misbachul Munir' },
          { nim: '24060124140203', name: 'Mohammad Najib Fitrianto' },
        ],
      },
    ],
  },
  {
    class_name: 'PPK-KelasC',
    description: 'Pengembangan Platform Khusus - Kelas C',
    groups: [
      {
        name: 'Kelompok 1',
        topic: 'Lab C1',
        members: [
          { nim: '24060124140204', name: 'ADELIA CLEARESTA' },
          { nim: '24060124130086', name: 'ARON SORIMUDA JOHANES PASARIBU' },
          { nim: '24060124130075', name: 'NAUFAL DWI YUSMAWAN' },
          { nim: '24060124130080', name: 'WIPIN SAPUTRA POH' },
        ],
      },
      {
        name: 'Kelompok 2',
        topic: 'Lab C1',
        members: [
          { nim: '24060124140185', name: 'Farhan M' },
          { nim: '24060124140198', name: 'Ilham Muhammad Raffi' },
          { nim: '24060124140139', name: 'Muhammad Fauzan Akbar' },
          { nim: '24060124140141', name: 'Muchammad Rajib Tafrichan' },
        ],
      },
      {
        name: 'Kelompok 3',
        topic: 'Lab C1',
        members: [
          { nim: '24060124120007', name: 'Agung Rama Pramana Putra' },
          { nim: '24060124120006', name: 'Aditya Sultonul Ulya' },
          { nim: '24060124140152', name: 'Adhyaksa Margandatua Banjar Nahor' },
        ],
      },
      {
        name: 'Kelompok 4',
        topic: 'Lab C1',
        members: [
          { nim: '24060122140141', name: 'Muhammad Hafidz Zulfikar' },
          { nim: '24060124120014', name: 'Aswalila Adha Putri Telaumbanua' },
          { nim: '24060124130076', name: 'Johan Reinhart Calvin' },
          { nim: '24060124130077', name: 'Laurensius Brian Prayoga' },
        ],
      },
      {
        name: 'Kelompok 5',
        topic: 'Lab C1',
        members: [
          { nim: '24060124130061', name: 'Rahmat Argyandha A' },
          { nim: '24060124140137', name: 'Farhan Dwiyan Akbar' },
          { nim: '24060124120016', name: 'Quinta Aurabiansyah' },
          { nim: '24060124140168', name: 'Christianna Olivia Juniarti M' },
        ],
      },
      {
        name: 'Kelompok 6',
        topic: 'Lab C1',
        members: [
          { nim: '24060124140188', name: 'Claudia Meitania Putri' },
          { nim: '24060124130067', name: 'Levi Ramot Siahaan' },
          { nim: '24060124140148', name: 'Muhammad Alfaiq Rido Salafy' },
          { nim: '24060124130097', name: 'Haikal Imam Ridha' },
        ],
      },
      {
        name: 'Kelompok 7',
        topic: 'Lab C2',
        members: [
          { nim: '24060124130071', name: 'Rafi Anandra Dharmawan' },
          { nim: '24060124130068', name: 'Rio Setiawan Hastanu Putra' },
          { nim: '24060124130082', name: 'Sarifa Nuha Ardanti Jusmar' },
          { nim: '24060123130107', name: 'Muhammad Renno Baihaqi' },
        ],
      },
      {
        name: 'Kelompok 8',
        topic: 'Lab C2',
        members: [
          { nim: '24060124140186', name: 'Adefritz Einar Sinaga' },
          { nim: '24060124120002', name: 'Birela Miadeta Purita' },
          { nim: '24060124130081', name: "Hana Nafi'atul Haq" },
          { nim: '24060124120017', name: 'Lintang Aulia Nuraini' },
          { nim: '24060124120035', name: 'Yuma Hazza Yuditama' },
        ],
      },
      {
        name: 'Kelompok 9',
        topic: 'Lab C2',
        members: [
          { nim: '24060124120021', name: 'Husni Ulyaa Khanifah' },
          { nim: '24060124120011', name: 'Khanza Qaila' },
          { nim: '24060124120022', name: 'Nabila Kayla Rafa' },
          { nim: '24060124120019', name: 'Nadia Azura Nurhaniya' },
          { nim: '24060124120050', name: 'Olivia Oktaviani' },
        ],
      },
      {
        name: 'Kelompok 10',
        topic: 'Lab C2',
        members: [
          { nim: '24060124140195', name: 'Azka Aqylla Maulana' },
          { nim: '24060124140161', name: 'Azka Wayasy Al Hafizh' },
          { nim: '24060124120013', name: 'Muhamad Kemal Faza' },
          { nim: '24060124140133', name: 'Muhammad Hafidh Al-Ghifari' },
          { nim: '24060124130095', name: 'Zulfa Nabilah' },
        ],
      },
      {
        name: 'Kelompok 11',
        topic: 'Lab C2',
        members: [
          { nim: '24060124140173', name: 'Mahasiswa 24060124140173' },
          { nim: '24060124140147', name: 'Adel Rayyan Hakim' },
          { nim: '24060124140132', name: 'Puti Shasta Khafiyani' },
          { nim: '24060124130066', name: 'Silvani Salsabilla' },
        ],
      },
      {
        name: 'Kelompok 12',
        topic: 'Lab C2',
        members: [
          { nim: '24060124140192', name: 'Aryo Pasya Ramadhan' },
          { nim: '24060124140181', name: 'Anas Ahsanu Amal' },
          { nim: '24060123140212', name: 'Alif Putra Wibowo' },
        ],
      },
    ],
  },
  {
    class_name: 'PPK-KelasD',
    description: 'Pengembangan Platform Khusus - Kelas D',
    groups: [
      {
        name: 'Kelompok 1',
        topic: 'Lab D1',
        members: [
          { nim: '24060124130110', name: 'Annis Fakhiroh Akbar' },
          { nim: '24060124120046', name: 'Romualdus Yoas Wicaksono' },
          { nim: '24060124140125', name: 'Varissa Nabila Kifli' },
          { nim: '24060124130114', name: 'Yustinus Hendi Setyawan' },
        ],
      },
      {
        name: 'Kelompok 2',
        topic: 'Lab D1',
        members: [
          { nim: '24060124140149', name: 'Devano Trestanto' },
          { nim: '24060124140150', name: 'Nashwa Aldebaran' },
          { nim: '24060124130064', name: 'Anggita Kirana Puspa' },
          { nim: '24060124130099', name: 'Dehar Zaidan Dzaki Amirullah' },
        ],
      },
      {
        name: 'Kelompok 3',
        topic: 'Lab D1',
        members: [
          { nim: '24060124140143', name: 'Binar Ridha Wiritanaya' },
          { nim: '24060124140166', name: 'Muhammad Farhan Abdul Azis' },
          { nim: '24060124140146', name: 'Shafa Aqilla Zahira' },
          { nim: '24060124130088', name: 'Syafira Azka Ramadhani' },
        ],
      },
      {
        name: 'Kelompok 4',
        topic: 'Lab D1',
        members: [
          { nim: '24060124120038', name: 'Alyssa Shane Kurniawan' },
          { nim: '24060124130087', name: 'Alodia Evelyn Pratikno' },
          { nim: '24060124130092', name: 'Syuraih Umar Khotthob' },
          { nim: '24060124140182', name: 'Shifa Buja Jauza' },
        ],
      },
      {
        name: 'Kelompok 5',
        topic: 'Lab D1',
        members: [
          { nim: '24060124140180', name: 'Eileen Albert Tandrio' },
          { nim: '24060124120029', name: 'Nouvella Rahmah Fitrah Legarsi' },
          { nim: '24060124130123', name: 'Muhammad Akmal Fazli Riyadi' },
          { nim: '24060124120003', name: 'Farras Hilmy Zaidan' },
        ],
      },
      {
        name: 'Kelompok 6',
        topic: 'Lab D1',
        members: [
          { nim: '24060124140136', name: 'Arini Latifatul Qalbiah' },
          { nim: '24060124120024', name: 'Ruth Septriana Sipangkar' },
          { nim: '24060124130116', name: 'Yasmina Syahidah' },
          { nim: '24060123140063', name: 'Bagas Nur Ardianto' },
        ],
      },
      {
        name: 'Kelompok 7',
        topic: 'Lab D2',
        members: [
          { nim: '24060124120010', name: 'Dhimas Reza Nafi Wahyudi' },
          { nim: '24060124130108', name: 'Elang Fadila Ahmad' },
          { nim: '24060124140140', name: 'Muhammad Ibrahim Alghifari' },
        ],
      },
      {
        name: 'Kelompok 8',
        topic: 'Lab D2',
        members: [
          { nim: '24060124130102', name: 'Muhammad Zaidan Alfarizi' },
          { nim: '24060124140130', name: 'Crystiano Bayu Satya Alves' },
          { nim: '24060124140184', name: 'Bahir Ananda Wibowo' },
          { nim: '24060124140145', name: 'Ferdy Prasetya Putra' },
        ],
      },
      {
        name: 'Kelompok 9',
        topic: 'Lab D2',
        members: [
          { nim: '24060124130094', name: 'Moses Morell Yosefan' },
          { nim: '24060124140194', name: 'Andiny Khaerany Suhartady' },
          { nim: '24060124140175', name: 'Mischa Nathanael Lumban Tobing' },
          { nim: '24060124130118', name: 'Dewangga Ramadhan Halim' },
        ],
      },
      {
        name: 'Kelompok 10',
        topic: 'Lab D2',
        members: [
          { nim: '24060124130121', name: 'Fazl Nizam Priyambodho' },
          { nim: '24060124140153', name: 'Iza Yunus Andhika' },
          { nim: '240601241', name: 'Cindy Kurniawan' },
          { nim: '24060124140174', name: 'Novelya Cherina' },
        ],
      },
      {
        name: 'Kelompok 11',
        topic: 'Lab D2',
        members: [
          { nim: '24060124130104', name: 'Mohammad Sulthon Ariefin' },
          { nim: '24060124140138', name: 'Menza Isaiah Tampubolon' },
          { nim: '24060124130113', name: 'Joshua Satria Kusuma' },
        ],
      },
      {
        name: 'Kelompok 12',
        topic: 'Lab D2',
        members: [
          { nim: '24060124130089', name: 'Arya Naufal Akmal' },
          { nim: '24060124140160', name: 'Basil Ayman Hariadi' },
          { nim: 'ganendra', name: 'Ganendra' },
          { nim: '24060123140140', name: 'Raditya Saputra' },
        ],
      },
    ],
  },
];

// Simpan juga file JSON-nya agar bisa dilihat / diimpor ulang lewat GUI kapan saja
fs.writeFileSync(
  path.resolve(__dirname, '../ppk-import.json'),
  JSON.stringify(ppkData, null, 2),
  'utf8'
);

async function main() {
  if (!isNeonConfigured) {
    console.error('❌ DATABASE_URL belum diatur di .env');
    process.exit(1);
  }

  await ensureNeonTables();

  let classesCount = 0;
  let groupsCount = 0;
  let studentsCount = 0;

  for (const cls of ppkData) {
    const existingCls = await sql`
      SELECT * FROM classes WHERE LOWER(TRIM(name)) = LOWER(TRIM(${cls.class_name}))
    `;
    let classRow;
    if (existingCls.length > 0) {
      const updated = await sql`
        UPDATE classes SET description = ${cls.description}
        WHERE id = ${existingCls[0].id}
        RETURNING *
      `;
      classRow = updated[0];
    } else {
      const inserted = await sql`
        INSERT INTO classes (name, description)
        VALUES (${cls.class_name}, ${cls.description})
        RETURNING *
      `;
      classRow = inserted[0];
    }
    classesCount++;

    for (const grp of cls.groups) {
      const membersText = grp.members.map((m) => m.name).join(', ');
      const existingGrp = await sql`
        SELECT * FROM groups
        WHERE class_id = ${classRow.id} AND LOWER(TRIM(name)) = LOWER(TRIM(${grp.name}))
      `;
      let groupRow;
      if (existingGrp.length > 0) {
        const updated = await sql`
          UPDATE groups SET topic = ${grp.topic}, members = ${membersText}
          WHERE id = ${existingGrp[0].id}
          RETURNING *
        `;
        groupRow = updated[0];
      } else {
        const inserted = await sql`
          INSERT INTO groups (class_id, name, topic, members, status)
          VALUES (${classRow.id}, ${grp.name}, ${grp.topic}, ${membersText}, 'waiting')
          RETURNING *
        `;
        groupRow = inserted[0];
      }
      groupsCount++;

      for (const st of grp.members) {
        const existingSt = await sql`
          SELECT * FROM students
          WHERE class_id = ${classRow.id} AND LOWER(TRIM(nim)) = LOWER(TRIM(${st.nim}))
        `;
        if (existingSt.length > 0) {
          await sql`
            UPDATE students SET name = ${st.name}, group_id = ${groupRow.id}
            WHERE id = ${existingSt[0].id}
          `;
        } else {
          await sql`
            INSERT INTO students (class_id, group_id, nim, name)
            VALUES (${classRow.id}, ${groupRow.id}, ${st.nim}, ${st.name})
          `;
        }
        studentsCount++;
      }
    }
  }

  console.log(
    `✅ Berhasil impor Pengembangan Platform Khusus ke Neon: ${classesCount} kelas, ${groupsCount} kelompok, ${studentsCount} mahasiswa!`
  );
}

main().catch((err) => {
  console.error('❌ Gagal impor PPK:', err.message);
  process.exit(1);
});
