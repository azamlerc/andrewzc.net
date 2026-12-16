/*
 * Hit or Miss Airlines' Reservation Processing System, Version 2.1
 * ------------
 * A JavaScript port of Hit_or_Miss_Main.c and Hit_or_Miss_Engine.c
 * (Andrew Carhart, CS 106A, Professor Robert Plummer, 1996-97).
 *
 * The program logic follows the C source line by line, including its quirks.
 * The seating grid is kept as one flat array so that writes past the end of a
 * row land in the next row, exactly as they did in the C two-dimensional array.
 * Each C call to GetLine() becomes "await GetLine()".
 */

/* P l a n e   s i z e   c o n s t a n t s  (set by "compiling", see bottom of file) */
let NUM_ROWS = 12;      /* Must be greater than 0 */
let NUM_SEATS = 6;      /* Must be between 1 and 15 */
let TOTAL_SEATS = NUM_ROWS * NUM_SEATS;
const NUM_STANDBYS = 20;

const COMMAND_PROMPT = "What is your command? > ";

/* E n u m e r a t i o n s */
const window_ = "window", middle = "middle", aisle = "aisle", whatever = "whatever";
const NEW = "new", EXISTING = "existing", BATCH = "batch";

/* The reservation files that were on the disk next to the program. */
const FILES = {
  "res.txt": "fitch 1\rbarcenas 2\rjones 1\rchan 1\rzelenko 1\rwing 1\rlanusse 1 w\rfogg 3\roliveira 1\rkhayat 2\rlevitt 1 a\rsmith 1 w\rwu 1\rtien 1 a\rwildgrube 2\rcastillo 2\rsmythe 1\rfernandez 1\rhart 1\rwilson 1\rmendoza 2",
  "big.txt": "Alpha 11\rBeta 12\rGamma 13\rDelta 14\rEpsilon 15\rA 16\rB 17\rC 18\rD 19\rE 20\rF 21",
  "pack.txt": "Me 4\rMyself 4\rI 4",
};

/* ------------------------------------------------------------------ */
/* Runtime: the bits of genlib, simpio, strlib, scanner and stdio used */
/* ------------------------------------------------------------------ */

class ProgramExit extends Error {}

function sprintf(fmt, ...args) {
  let i = 0;
  return fmt.replace(/%(-?)(\d*)([dsc%])/g, (m, left, width, type) => {
    if (type === "%") return "%";
    let v = args[i++];
    let s = type === "d" ? String(Math.trunc(v)) : String(v);
    if (width) s = left ? s.padEnd(+width) : s.padStart(+width);
    return s;
  });
}
function printf(fmt, ...args) { Term.write(sprintf(fmt, ...args)); }

/* genlib Error(): print the message and exit the program. */
function Error_(msg) {
  Term.write("Error: " + msg + "\n");
  throw new ProgramExit();
}

async function GetLine() { return Term.getLine(); }

function StringEqual(a, b) { return a === b; }
function IthChar(s, i) { return i < s.length ? s[i] : "\0"; }
function tolower(c) { return c.toLowerCase(); }
function StringToInteger(s) {
  if (!/^\s*[+-]?\d+\s*$/.test(s)) Error_("StringToInteger called on illegal number " + s);
  return parseInt(s, 10) | 0;
}

/* scanner.c: tokens are runs of letters and digits, or single other characters. */
const Scanner = {
  buffer: "", cp: 0, ignoreSpaces: false,
  skip() { while (this.cp < this.buffer.length && /\s/.test(this.buffer[this.cp])) this.cp++; },
};
function InitScanner(line) { Scanner.buffer = line; Scanner.cp = 0; Scanner.ignoreSpaces = false; }
function IgnoreSpaces(flag) { Scanner.ignoreSpaces = flag; }
function AtEndOfLine() {
  if (Scanner.ignoreSpaces) Scanner.skip();
  return Scanner.cp >= Scanner.buffer.length;
}
function GetNextToken() {
  if (Scanner.ignoreSpaces) Scanner.skip();
  const s = Scanner.buffer;
  if (Scanner.cp >= s.length) return "";
  const start = Scanner.cp;
  if (/[A-Za-z0-9]/.test(s[start])) {
    while (Scanner.cp < s.length && /[A-Za-z0-9]/.test(s[Scanner.cp])) Scanner.cp++;
  } else {
    Scanner.cp++;
  }
  return s.substring(start, Scanner.cp);
}

/* A tiny stdio: Mac file names are case-insensitive, and CR means newline. */
const EOF = null;
function fopen(name) {
  const key = Object.keys(FILES).find(k => k.toLowerCase() === name.toLowerCase());
  if (key === undefined) return null;
  return { text: FILES[key].replace(/\r\n?/g, "\n"), pos: 0 };
}
function getc(f) { return f.pos < f.text.length ? f.text[f.pos++] : EOF; }
function ReadLine(f) {
  let line = "";
  let c;
  while ((c = getc(f)) !== EOF && c !== "\n") line += c;
  return line;
}
function fclose(f) {}

/* ------------------------------------------------------------------ */
/* Records                                                             */
/* ------------------------------------------------------------------ */

function NewPlane() {
  const grid = new Array(TOTAL_SEATS).fill(-1);
  return {
    /* SeatingArray[row][seat], stored flat like C memory */
    grid,
    get(row, seat) { return grid[row * NUM_SEATS + seat]; },
    set(row, seat, v) { grid[row * NUM_SEATS + seat] = v; },
    RowDef: new Array(NUM_SEATS),
    Passenger: Array.from({ length: TOTAL_SEATS }, () => ({})),
    Standby: Array.from({ length: NUM_STANDBYS }, () => ({})),
  };
}

/* ================================================================== */
/* Hit_or_Miss_Main.c                                                  */
/* ================================================================== */

async function main() {
  const Plane = NewPlane();
  let command;

  InitPlane(Plane);
  window.currentPlane = Plane;

  printf("Welcome to Hit or Miss Airlines' Reservation Processing System.\n");
  printf("Version 2.1 by Andrew Carhart.\n");

  while (true) {
    PrintMenu();
    command = await GetCommand();
    if (command === "q") break;
    await ExecuteCommand(command, Plane);
  }
}

function PrintMenu() {
  printf("\nCommands:\n");
  printf("   R) Reserve Seats\n");
  printf("   C) Cancel Reservations\n");
  printf("   P) Print Seating Chart\n");
  printf("   L) Print the Passenger List\n");
  printf("   E) Check a Passenger Entry\n");
  printf("   A) Check Availability\n");
  printf("   S) Show Standbys\n");
  printf("   F) Read a Reservation File\n");
  printf("   Q) Quit\n\n");
}

async function GetCommand() {
  printf(COMMAND_PROMPT);
  const input = await GetLine();
  return tolower(IthChar(input, 0));
}

async function ExecuteCommand(command, PlanePtr) {
  printf("\n");
  switch (command) {
    case "r": await ReserveSeats(PlanePtr); break;
    case "c": await CancelReservation(PlanePtr); break;
    case "p": PrintSeatingChart(PlanePtr); break;
    case "l": PrintPassengerList(PlanePtr); break;
    case "e": await CheckPassengerRecord(PlanePtr); break;
    case "a": CheckAvailability(PlanePtr); break;
    case "s": ShowStandbys(PlanePtr); break;
    case "f": await ReadFile(PlanePtr); break;
    default: printf("Sorry, that is not a valid command.\n");
  }
}

async function ReserveSeats(PlanePtr) {
  printf("Making a new reservation:\n\n");
  printf("Please enter the party's name, the number of people in party,\n");
  printf("and (optionally) the seat preference. Use spaces to separate input.\n");
  printf("The seat preference should be w)indow, a)isle, or m)iddle.\n");
  printf(" > ");
  const input = await GetLine();
  await ProcessReservationLine(input, NEW, PlanePtr);
}

async function CancelReservation(PlanePtr) {
  printf("Cancelling a reservation:\n\n");
  printf("Please enter the party's name: > ");
  const input = await GetLine();
  ProcessCancellationLine(input, PlanePtr);
}

function PrintSeatingChart(PlanePtr) {
  let row, seat, ID;
  printf("Seating Chart for this flight:\n\n    ");
  for (seat = 0; seat < NUM_SEATS; seat++) printf("%c          ", SeatNumberToLetter(seat));
  printf("\n    ");
  for (seat = 0; seat < NUM_SEATS; seat++) printf("%-10s ", SeatTypeToString(PlanePtr.RowDef[seat]));
  printf("\n    ");
  for (seat = 0; seat < NUM_SEATS; seat++) printf("---------- ");
  printf("\n");
  for (row = 0; row < NUM_ROWS; row++) {
    printf("%3d ", row + 1);
    for (seat = 0; seat < NUM_SEATS; seat++) {
      ID = PlanePtr.get(row, seat);
      if (ID === -1) printf("\u2014\u2014         ");
      else printf("%-10s ", PlanePtr.Passenger[ID].Name);
    }
    printf("\n");
  }
}

function PrintPassengerList(PlanePtr) {
  let ID;
  printf("Passenger List for this flight:\n\n");
  printf("Name       Row     Seat    Party   Seat Preference\n");
  printf("----       ----    ----    -----   ---------------\n");
  for (ID = 0; ID < TOTAL_SEATS; ID++) {
    const p = PlanePtr.Passenger[ID];
    if (!StringEqual(p.Name, "")) {
      printf("%-11s", p.Name);
      printf("%-7d ", p.Row + 1);
      if (p.NumInParty === 1) printf("%c       ", SeatNumberToLetter(p.Seat));
      else printf("%c-%c     ", SeatNumberToLetter(p.Seat), SeatNumberToLetter(p.Seat + p.NumInParty - 1));
      printf("%-7d ", p.NumInParty);
      printf("%-13s", SeatTypeToString(p.SeatPreference));
      printf("\n");
    }
  }
}

async function CheckPassengerRecord(PlanePtr) {
  printf("Checking passenger record:\n\n");
  printf("Please enter the passenger's name: > ");
  const input = await GetLine();
  let ID = GetPassengerID(input, PlanePtr);
  if (ID !== -1) {
    PrintPassengerRecord(ID, EXISTING, PlanePtr);
  } else {
    ID = GetStandbyID(input, PlanePtr);
    if (ID !== -1) PrintStandbyRecord(ID, EXISTING, PlanePtr);
    else printf("\nSorry, that name was not found.\n");
  }
}

function CheckAvailability(PlanePtr) {
  printf("Checking seat availability:\n\n");
  printf("There are %d available seats.\n", GetNumFreeSeats(PlanePtr));
}

function ShowStandbys(PlanePtr) {
  printf("Standby List for this flight:\n\n");
  printf("No. Name       Party   Seat Preference\n");
  printf("--- ----       -----   ---------------\n");
  for (let i = 0; i < NUM_STANDBYS; i++) {
    const s = PlanePtr.Standby[i];
    if (!StringEqual(s.Name, "")) {
      printf("%-4d", i + 1);
      printf("%-11s", s.Name);
      printf("%-7d ", s.NumInParty);
      printf("%-13s", SeatTypeToString(s.SeatPreference));
      printf("\n");
    }
  }
}

async function ReadFile(PlanePtr) {
  let infile, counter = 0, fileline, c, AtEndOfFile = false;
  printf("Reading in a text file of reservations:\n\n");
  infile = await OpenUserFile();
  while (!AtEndOfFile) {
    c = getc(infile);
    if (c === EOF) {
      AtEndOfFile = true;
    } else {
      fileline = c + ReadLine(infile);
      await ProcessReservationLine(fileline, BATCH, PlanePtr);
      counter++;
    }
  }
  printf("\nProcessed reservations for %d parties from file.\n", counter);
  fclose(infile);
}

function CharToSeatType(c) {
  switch (tolower(c)) {
    case "w": return window_;
    case "a": return aisle;
    case "m": return middle; /* there are some weird people. */
    default:
      printf("Error(CharToSeatType): no such seat preference: \"%c\". Assuming no preference.\n", c);
      return whatever;
  }
}

function SeatTypeToString(seat) {
  switch (seat) {
    case window_: return "window";
    case aisle: return "aisle";
    case middle: return "middle";
    case whatever: return "no preference";
    default: return "error";
  }
}

function SeatNumberToLetter(seat) { return String.fromCharCode(65 + seat); }

/* ================================================================== */
/* Hit_or_Miss_Engine.c                                                */
/* ================================================================== */

function InitPlane(PlanePtr) {
  for (let i = 0; i < TOTAL_SEATS; i++) {
    PlanePtr.grid[i] = -1;
    Object.assign(PlanePtr.Passenger[i], { Name: "", Row: -1, Seat: -1, NumInParty: 0, SeatPreference: whatever });
  }
  for (let i = 0; i < NUM_STANDBYS; i++) {
    Object.assign(PlanePtr.Standby[i], { Name: "", NumInParty: 0, SeatPreference: whatever });
  }
  DefineRow(PlanePtr);
}

function DefineRow(PlanePtr) {
  const R = PlanePtr.RowDef;
  R[0] = window_;
  for (let i = 1; i < NUM_SEATS - 1; i++) R[i] = middle;
  R[NUM_SEATS - 1] = window_;
  switch (NUM_SEATS) {
    case 1: case 2: case 3:
      break;
    case 4: case 5:
      R[1] = aisle; R[2] = aisle;
      break;
    case 6:
      R[2] = aisle; R[3] = aisle;
      break;
    case 7: case 8: case 9:
      R[1] = aisle; R[2] = aisle; R[NUM_SEATS - 3] = aisle; R[NUM_SEATS - 2] = aisle;
      break;
    case 10: case 11: case 12:
      R[2] = aisle; R[3] = aisle; R[NUM_SEATS - 4] = aisle; R[NUM_SEATS - 3] = aisle;
      break;
    case 13: case 14: case 15:
      R[3] = aisle; R[4] = aisle; R[NUM_SEATS - 5] = aisle; R[NUM_SEATS - 4] = aisle;
      break;
    default:
      printf("Error: they don't make planes that wide.\n");
  }
}

async function ProcessReservationLine(input, Reservation, PlanePtr) {
  let Name, NumInParty, SeatPreference;
  InitScanner(input);
  IgnoreSpaces(true);
  if (AtEndOfLine()) {
    printf("Bad input: missing name and number in party.\n");
  } else {
    Name = GetNextToken();
    if (AtEndOfLine()) {
      printf("Bad input: missing number in party.\n");
    } else {
      if (GetPassengerID(Name, PlanePtr) !== -1 || GetStandbyID(Name, PlanePtr) !== -1) {
        switch (Reservation) {
          case BATCH:
            printf("Error: name already in use.\n");
            break;
          case NEW:
            printf("\nSorry, someone with that name has already made reservations.\n");
            printf("Please use a unique name.\n");
            break;
        }
      } else {
        NumInParty = StringToInteger(GetNextToken());
        if (AtEndOfLine()) {
          await PlacePartyOnPlane(Name, NumInParty, whatever, Reservation, PlanePtr);
        } else {
          SeatPreference = CharToSeatType(IthChar(GetNextToken(), 0));
          if (AtEndOfLine()) {
            await PlacePartyOnPlane(Name, NumInParty, SeatPreference, Reservation, PlanePtr);
          } else {
            printf("Bad input: Too much information.\n");
          }
        }
      }
    }
  }
}

async function PlacePartyOnPlane(Name, NumInParty, SeatPreference, Reservation, PlanePtr) {
  let ID, command, NumToSeat, LargestFreeBlock, blockCount;
  const pos = { row: 0, seat: 0 };
  const IDarray = []; /* GetBlock(NumInParty * sizeof(int)), never freed */

  const foundSeats = FindSeatsOnPlane(NumInParty, SeatPreference, pos, PlanePtr);
  if (foundSeats) {
    ID = BookSeats(Name, pos.row, pos.seat, NumInParty, SeatPreference, PlanePtr);
    PrintPassengerRecord(ID, Reservation, PlanePtr);
  } else {
    if (GetNumFreeSeats(PlanePtr) >= NumInParty) {
      if (Reservation === BATCH) {
        command = "s";
      } else {
        printf("\nThere are no unoccupied blocks of seats that large. You may:\n");
        printf("   B) Break up the party into smaller parties\n");
        printf("   S) Place the party on standby\n");
        printf("   C) Cancel reservation\n\n");
        command = await GetCommand();
        printf("\n");
      }
      switch (command) {
        case "b":
          NumToSeat = NumInParty;
          blockCount = 0;
          while (NumToSeat > 0) {
            LargestFreeBlock = GetLargestFreeBlock(NumToSeat, pos, PlanePtr);
            IDarray[blockCount] = BookSeats(Name, pos.row, pos.seat, LargestFreeBlock, SeatPreference, PlanePtr);
            PrintPassengerRecord(IDarray[blockCount], BATCH, PlanePtr);
            blockCount++;
            NumToSeat -= LargestFreeBlock;
          }
          printf("Party broken up into %d blocks.\n", blockCount);
          break;
        case "s":
          ID = PlaceOnStandby(Name, NumInParty, SeatPreference, PlanePtr);
          PrintStandbyRecord(ID, Reservation, PlanePtr);
          break;
        case "c":
          printf("Reservation request cancelled.\n");
          break;
      }
    } else {
      if (Reservation === BATCH) {
        command = "s";
      } else {
        printf("\nThere are not enough available seats for that party. You may:\n");
        printf("   S) Place the party on standby\n");
        printf("   C) Cancel reservation\n\n");
        command = await GetCommand();
        printf("\n");
      }
      switch (command) {
        case "s":
          ID = PlaceOnStandby(Name, NumInParty, SeatPreference, PlanePtr);
          PrintStandbyRecord(ID, Reservation, PlanePtr);
          break;
        case "c":
          printf("Reservation request cancelled.\n");
          break;
      }
    }
  }
}

function FindSeatsOnPlane(NumInParty, SeatPreference, pos, PlanePtr) {
  let counter, row = 0, seat = 0;
  let FoundSeat = false, FoundPreferredSeat = false, FoundUnpreferredSeat = false;

  while (!FoundSeat && !FoundPreferredSeat) {
    if (seat >= NUM_SEATS) {
      seat = 0;
      row++;
    } else {
      if (row === NUM_ROWS) return FoundUnpreferredSeat;
      counter = 0;
      while (PlanePtr.get(row, seat) === -1) {
        counter++;
        if (counter === NumInParty) {
          if (NumInParty === 1) {
            if (PlanePtr.RowDef[seat] === SeatPreference) {
              pos.row = row; pos.seat = seat;
              FoundPreferredSeat = true;
              break;
            } else {
              if (!FoundUnpreferredSeat) { pos.row = row; pos.seat = seat; }
              FoundUnpreferredSeat = true;
              seat++;
              if (seat >= NUM_SEATS) break;
              counter = 0;
            }
          } else {
            pos.row = row;
            pos.seat = seat - NumInParty + 1; /* that is, the first seat in the block! */
            FoundSeat = true;
            break;
          }
        } else {
          seat++;
          if (seat >= NUM_SEATS) break;
        }
      }
      if (FoundSeat || FoundPreferredSeat) return true;
      else seat++;
    }
  }
}

function BookSeats(Name, row, seat, NumInParty, SeatPreference, PlanePtr) {
  const ID = GetNewPassengerID(PlanePtr);
  const p = PlanePtr.Passenger[ID];
  p.Name = Name;
  for (let i = 0; i < NumInParty; i++) PlanePtr.set(row, seat + i, ID);
  p.Row = row;
  p.Seat = seat;
  p.NumInParty = NumInParty;
  p.SeatPreference = SeatPreference;
  return ID;
}

function PlaceOnStandby(Name, NumInParty, SeatPreference, PlanePtr) {
  const ID = GetNewStandbyID(PlanePtr);
  if (ID !== -1) Object.assign(PlanePtr.Standby[ID], { Name, NumInParty, SeatPreference });
  return ID;
}

function PrintPassengerRecord(ID, Reservation, PlanePtr) {
  const p = PlanePtr.Passenger[ID];
  switch (Reservation) {
    case NEW:
      printf("\nReservation made for party #%d:\n\n", ID + 1);
      break;
    case EXISTING:
      printf("\nPassenger record for party #%d:\n\n", ID + 1);
      break;
    case BATCH:
      printf("Reservation made for %s, party of %d, row %d, seat", p.Name, p.NumInParty, p.Row + 1);
      if (p.NumInParty === 1) printf(" %c.\n", SeatNumberToLetter(p.Seat));
      else printf("s %c-%c.\n", SeatNumberToLetter(p.Seat), SeatNumberToLetter(p.Seat + p.NumInParty - 1));
      break;
  }
  if (Reservation !== BATCH) {
    printf("   Name: ");
    printf("%s", p.Name);
    printf("\n   Number in party: %d\n", p.NumInParty);
    printf("   Seat preference: ");
    printf("%s", SeatTypeToString(p.SeatPreference));
    printf("\n   Row: %d\n", p.Row + 1);
    if (p.NumInParty === 1) printf("   Seat: %c\n", SeatNumberToLetter(p.Seat));
    else printf("   Seats: %c-%c\n", SeatNumberToLetter(p.Seat), SeatNumberToLetter(p.Seat + p.NumInParty - 1));
  }
}

function PrintStandbyRecord(ID, Reservation, PlanePtr) {
  if (ID === -1) {
    switch (Reservation) {
      case NEW:
      case EXISTING:
        printf("Sorry, there is no more room on the standby list.\n");
        break;
      case BATCH:
        printf("Error: no more room on standby list.\n");
        break;
    }
  } else {
    const s = PlanePtr.Standby[ID];
    switch (Reservation) {
      case NEW:
        printf("Party placed on standby list at position #%d:\n\n", ID + 1);
        break;
      case EXISTING:
        printf("\nInformation for party on standby at position #%d:\n\n", ID + 1);
        break;
      case BATCH:
        printf("%s, party of %d, placed on standby at position #%d:\n", s.Name, s.NumInParty, ID + 1);
        break;
    }
    if (Reservation !== BATCH) {
      printf("   Name: ");
      printf("%s", s.Name);
      printf("\n   Number in party: %d\n", s.NumInParty);
      printf("   Seat preference: ");
      printf("%s", SeatTypeToString(s.SeatPreference));
      printf("\n");
    }
  }
}

function ProcessCancellationLine(input, PlanePtr) {
  let Name, ID, counter, i;
  InitScanner(input);
  IgnoreSpaces(true);
  if (AtEndOfLine()) {
    printf("Bad input: missing name.\n");
  } else {
    Name = GetNextToken();
    if (AtEndOfLine()) {
      ID = GetStandbyID(Name, PlanePtr);
      if (ID !== -1) {
        TakePartyOffStandby(ID, PlanePtr);
        printf("\nStandby reservation for party #%d cancelled.\n", ID + 1);
      } else {
        ID = GetPassengerID(Name, PlanePtr);
        if (ID === -1) {
          printf("Error: no party with that name.\n");
        } else {
          counter = 0;
          while (ID !== -1) {
            const p = PlanePtr.Passenger[ID];
            for (i = 0; i < p.NumInParty; i++) PlanePtr.set(p.Row, p.Seat + i, -1);
            Object.assign(p, { Name: "", Row: -1, Seat: -1, NumInParty: 0, SeatPreference: whatever });
            counter++;
            ID = GetPassengerID(Name, PlanePtr);
          }
          printf("\nReservations for %s cancelled.\n", Name);
          PlaceStandbysOnPlane(PlanePtr);
        }
      }
    } else {
      printf("Bad input: Too much information.\n");
    }
  }
}

function TakePartyOffStandby(ID, PlanePtr) {
  const S = PlanePtr.Standby;
  for (let i = ID; i < NUM_STANDBYS - 1; i++) {
    S[i].Name = S[i + 1].Name;
    S[i].NumInParty = S[i + 1].NumInParty;
    S[i].SeatPreference = S[i + 1].SeatPreference;
  }
  Object.assign(S[NUM_STANDBYS - 1], { Name: "", NumInParty: 0, SeatPreference: whatever });
}

function PlaceStandbysOnPlane(PlanePtr) {
  let ID, i;
  const pos = { row: 0, seat: 0 };
  const PartiesToRemove = [];
  let NumPartiesToRemove = 0;

  for (i = 0; i < NUM_STANDBYS; i++) {
    const s = PlanePtr.Standby[i];
    const foundSeats = FindSeatsOnPlane(s.NumInParty, s.SeatPreference, pos, PlanePtr);
    if (foundSeats) {
      ID = BookSeats(s.Name, pos.row, pos.seat, s.NumInParty, s.SeatPreference, PlanePtr);
      PrintPassengerRecord(ID, BATCH, PlanePtr);
      PartiesToRemove[NumPartiesToRemove] = s.Name;
      NumPartiesToRemove++;
    }
  }
  for (i = 0; i < NumPartiesToRemove; i++) {
    TakePartyOffStandby(GetStandbyID(PartiesToRemove[i], PlanePtr), PlanePtr);
  }
}

async function OpenUserFile() {
  let filename, result;
  while (true) {
    printf("Please enter the name of the reservation file you want to use: > ");
    filename = await GetLine();
    result = fopen(filename);
    if (result !== null) break;
    printf("Sorry, can't open the file \"%s\".\n", filename);
  }
  printf("\n");
  return result;
}

function GetNewPassengerID(PlanePtr) {
  for (let i = 0; i < TOTAL_SEATS; i++) if (StringEqual(PlanePtr.Passenger[i].Name, "")) return i;
  return -1;
}
function GetPassengerID(Name, PlanePtr) {
  for (let i = 0; i < TOTAL_SEATS; i++) if (StringEqual(PlanePtr.Passenger[i].Name, Name)) return i;
  return -1;
}
function GetNewStandbyID(PlanePtr) {
  for (let i = 0; i < NUM_STANDBYS; i++) if (StringEqual(PlanePtr.Standby[i].Name, "")) return i;
  return -1;
}
function GetStandbyID(Name, PlanePtr) {
  for (let i = 0; i < NUM_STANDBYS; i++) if (StringEqual(PlanePtr.Standby[i].Name, Name)) return i;
  return -1;
}

function GetNumFreeSeats(PlanePtr) {
  let counter = 0;
  for (let row = 0; row < NUM_ROWS; row++)
    for (let seat = 0; seat < NUM_SEATS; seat++)
      if (PlanePtr.get(row, seat) === -1) counter++;
  return counter;
}

function GetLargestFreeBlock(NumToSeat, pos, PlanePtr) {
  let blockRow, blockFirstSeat, counter = 0, LargestFreeBlock = 0;
  for (let row = 0; row < NUM_ROWS; row++) {
    for (let seat = 0; seat < NUM_SEATS; seat++) {
      if (PlanePtr.get(row, seat) === -1 && !(counter === NUM_SEATS)) {
        if (counter === 0) { blockRow = row; blockFirstSeat = seat; }
        counter++;
      } else {
        if (LargestFreeBlock < counter) {
          LargestFreeBlock = counter;
          pos.row = blockRow;
          pos.seat = blockFirstSeat;
        }
        counter = 0;
      }
    }
  }
  if (LargestFreeBlock < counter) {
    LargestFreeBlock = counter;
    pos.row = blockRow;
    pos.seat = blockFirstSeat;
  }
  return LargestFreeBlock > NumToSeat ? NumToSeat : LargestFreeBlock;
}

/* ================================================================== */
/* The console window (THINK C's stdio window, more or less)          */
/* ================================================================== */

const Term = {
  out: "",
  line: "",
  queue: [],
  waiting: null,
  running: false,

  write(s) {
    this.out += s;
    if (this.out.length > 200000) this.out = this.out.slice(-150000);
    scheduleRender();
  },
  getLine() {
    if (this.queue.length) {
      const line = this.queue.shift();
      this.write(line + "\n");
      return Promise.resolve(line);
    }
    return new Promise(resolve => { this.waiting = resolve; scheduleRender(); });
  },
  enter(line) {
    if (this.waiting) {
      const resolve = this.waiting;
      this.waiting = null;
      this.write(line + "\n");
      resolve(line);
    } else {
      this.queue.push(line);
    }
  },
};

let renderPending = false;
function scheduleRender() {
  if (renderPending) return;
  renderPending = true;
  requestAnimationFrame(() => { renderPending = false; render(); });
}

/* ================================================================== */
/* Page wiring                                                         */
/* ================================================================== */

const $ = id => document.getElementById(id);

const PALETTE = [
  "#FF6666", "#66CCFF", "#FFCC33", "#99CC66", "#CC99FF", "#FF9933",
  "#33CCCC", "#FF99CC", "#CCCC33", "#6699FF", "#CC6633", "#66CC99",
  "#FF66CC", "#999966", "#3399CC", "#CC3366",
];
let colorFor = new Map();
function partyColor(name) {
  if (!colorFor.has(name)) colorFor.set(name, PALETTE[colorFor.size % PALETTE.length]);
  return colorFor.get(name);
}

let builtFor = null;
let highlightName = null;

function buildSeatMap(P) {
  const cabin = $("cabin");
  cabin.innerHTML = "";
  const tpl = [];
  /* A gap between two neighbouring aisle seats is where the aisle goes. */
  const gaps = new Set();
  for (let s = 0; s < NUM_SEATS - 1; s++) {
    if (P.RowDef[s] === aisle && P.RowDef[s + 1] === aisle) gaps.add(s);
  }
  for (let s = 0; s < NUM_SEATS; s++) {
    tpl.push("var(--seat)");
    if (gaps.has(s)) tpl.push("var(--aisle)");
  }
  const cols = "var(--rownum) " + tpl.join(" ") + " var(--rownum)";
  cabin.style.gridTemplateColumns = cols;

  const head = (txt, cls) => {
    const d = document.createElement("div");
    d.className = cls;
    d.textContent = txt;
    cabin.appendChild(d);
  };
  head("", "rownum");
  for (let s = 0; s < NUM_SEATS; s++) {
    head(SeatNumberToLetter(s), "colhead " + (P.RowDef[s] || ""));
    if (gaps.has(s)) head("", "aisle");
  }
  head("", "rownum");

  for (let r = 0; r < NUM_ROWS; r++) {
    head(r + 1, "rownum");
    for (let s = 0; s < NUM_SEATS; s++) {
      const d = document.createElement("div");
      d.className = "seat";
      d.id = `seat-${r}-${s}`;
      d.dataset.row = r;
      d.dataset.seat = s;
      d.addEventListener("mouseenter", () => {
        const ID = window.currentPlane && window.currentPlane.get(r, s);
        highlightName = ID >= 0 ? window.currentPlane.Passenger[ID].Name : null;
        render();
      });
      d.addEventListener("mouseleave", () => { highlightName = null; render(); });
      cabin.appendChild(d);
      if (gaps.has(s)) head("", "aisle");
    }
    head(r + 1, "rownum");
  }
  /* Narrow the seats so wide planes still fit in the panel. */
  const plane = $("plane");
  const avail = Math.min(plane.clientWidth || 330, 460);
  const room = avail - 60 - 36 - 12 - gaps.size * 14 - (NUM_SEATS + gaps.size + 1) * 3;
  const seatW = Math.max(12, Math.min(30, Math.floor(room / NUM_SEATS)));
  plane.style.setProperty("--seat", seatW + "px");
  plane.style.setProperty("--seat-font", (seatW >= 26 ? 9 : seatW >= 20 ? 7 : 0) + "px");
  builtFor = P;
}

function render() {
  /* console */
  const screen = $("screen");
  if (screen.firstChild.nodeType !== 3) screen.insertBefore(document.createTextNode(""), screen.firstChild);
  const showLine = Term.running && Term.waiting;
  screen.firstChild.nodeValue = Term.out + (showLine ? Term.line : "");
  $("cursor").style.display = showLine ? "" : "none";
  screen.scrollTop = screen.scrollHeight;

  /* plane */
  const P = window.currentPlane;
  if (!P) return;
  if (builtFor !== P) buildSeatMap(P);

  let free = 0;
  for (let r = 0; r < NUM_ROWS; r++) {
    for (let s = 0; s < NUM_SEATS; s++) {
      const d = $(`seat-${r}-${s}`);
      const ID = P.get(r, s);
      if (ID === -1) {
        free++;
        d.textContent = "";
        d.style.background = "";
        d.className = "seat";
        d.title = `Row ${r + 1}, seat ${SeatNumberToLetter(s)} (${SeatTypeToString(P.RowDef[s])}): empty`;
      } else {
        const p = P.Passenger[ID];
        d.textContent = p.Name.slice(0, 5);
        d.style.background = partyColor(p.Name);
        d.className = "seat taken" + (highlightName === p.Name ? " hl" : "") + (highlightName && highlightName !== p.Name ? " dim" : "");
        d.title = `Row ${r + 1}, seat ${SeatNumberToLetter(s)}: ${p.Name}, party of ${p.NumInParty}`;
      }
    }
  }
  $("free").textContent = free;
  $("total").textContent = TOTAL_SEATS;

  /* manifest */
  const seen = new Map();
  for (const p of P.Passenger) {
    if (p.Name === "") continue;
    if (!seen.has(p.Name)) seen.set(p.Name, { n: 0, blocks: [] });
    const e = seen.get(p.Name);
    e.n += p.NumInParty;
    const a = SeatNumberToLetter(p.Seat), b = SeatNumberToLetter(p.Seat + p.NumInParty - 1);
    e.blocks.push(`${p.Row + 1}${p.NumInParty === 1 ? a : a + "-" + b}`);
  }
  const ul = $("manifest");
  ul.innerHTML = "";
  for (const [name, e] of seen) {
    const li = document.createElement("li");
    li.innerHTML = `<span class="swatch"></span><b></b> <span class="dim-text"></span>`;
    li.querySelector(".swatch").style.background = partyColor(name);
    li.querySelector("b").textContent = name;
    li.querySelector(".dim-text").textContent = `(${e.n}) ${e.blocks.join(", ")}`;
    li.addEventListener("mouseenter", () => { highlightName = name; render(); });
    li.addEventListener("mouseleave", () => { highlightName = null; render(); });
    if (highlightName === name) li.className = "hl";
    ul.appendChild(li);
  }
  if (!seen.size) ul.innerHTML = "<li><i>Nobody has booked yet.</i></li>";

  const ol = $("standby");
  ol.innerHTML = "";
  let n = 0;
  for (const s of P.Standby) {
    if (s.Name === "") continue;
    n++;
    const li = document.createElement("li");
    li.textContent = `${s.Name} (${s.NumInParty})`;
    ol.appendChild(li);
  }
  if (!n) ol.innerHTML = "<li><i>Empty.</i></li>";
}

function setTitle(t) { $("wintitle").textContent = t; }

async function run() {
  Term.out = "";
  Term.line = "";
  Term.queue = [];
  Term.waiting = null;
  Term.running = true;
  colorFor = new Map();
  setTitle("Hit or Miss");
  $("win").classList.remove("exited");
  try {
    await main();
  } catch (e) {
    if (!(e instanceof ProgramExit)) { console.error(e); Term.write("\n" + e + "\n"); }
  }
  Term.running = false;
  setTitle("Hit or Miss \u2014 exited");
  $("win").classList.add("exited");
  scheduleRender();
}

/* "Compile" with new constants from the header panel. */
function compile(rows, seats) {
  NUM_ROWS = rows;
  NUM_SEATS = seats;
  TOTAL_SEATS = NUM_ROWS * NUM_SEATS;
  $("hdr-rows").value = rows;
  $("hdr-seats").value = seats;
  run();
}

function setupInput() {
  const input = $("kbd");
  const screen = $("screen");
  $("win").addEventListener("click", () => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return; /* let people select and copy text */
    input.focus({ preventScroll: true });
  });
  /* Typing anywhere on the page goes to the console, unless it's in a form control. */
  document.addEventListener("keydown", e => {
    if (document.activeElement === input || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest && e.target.closest("select, button, a, input")) return;
    if (e.key.length === 1 || e.key === "Enter") {
      input.focus({ preventScroll: true });
    }
  }, true);
  input.addEventListener("focus", () => $("win").classList.add("focused"));
  input.addEventListener("blur", () => $("win").classList.remove("focused"));

  input.addEventListener("keydown", e => {
    if (!Term.running) {
      e.preventDefault();
      compile(NUM_ROWS, NUM_SEATS);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const line = input.value;
      input.value = "";
      Term.line = "";
      Term.enter(line);
    }
  });
  input.addEventListener("input", () => {
    let v = input.value;
    if (v.includes("\n")) {
      const parts = v.split(/\r?\n/);
      const rest = parts.pop();
      for (const p of parts) Term.enter(p);
      v = rest;
      input.value = v;
    }
    Term.line = v;
    scheduleRender();
  });
}

function setupHeaderPanel() {
  const rows = $("hdr-rows"), seats = $("hdr-seats");
  for (let i = 1; i <= 40; i++) rows.add(new Option(i, i));
  for (let i = 1; i <= 18; i++) seats.add(new Option(i, i));
  $("hdr-make").addEventListener("click", () => {
    compile(+rows.value, +seats.value);
    $("kbd").focus({ preventScroll: true });
  });
}

function setupCounter() {
  let n = 1;
  try {
    n = (parseInt(localStorage.getItem("hitormiss-visits"), 10) || 0) + 1;
    localStorage.setItem("hitormiss-visits", n);
  } catch (e) {}
  $("counter").textContent = String(n).padStart(6, "0");
  $("counter-label").textContent = n === 1 ? "time" : "times";
}

window.addEventListener("DOMContentLoaded", () => {
  setupInput();
  setupHeaderPanel();
  setupCounter();
  const q = new URLSearchParams(location.search);
  const r = Math.min(40, Math.max(1, parseInt(q.get("rows"), 10) || 12));
  const s = Math.min(18, Math.max(1, parseInt(q.get("seats"), 10) || 6));
  compile(r, s);
  if (matchMedia("(pointer: fine)").matches) $("kbd").focus({ preventScroll: true });
});
