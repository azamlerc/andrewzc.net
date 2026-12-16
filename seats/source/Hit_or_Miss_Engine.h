/*
 * File: Hit_or_Miss_Engine.h
 * ------------
 * Andrew Carhart
 * Computer Science 106A
 * Professor: Robert Plummer
 * Section leader: Alan Frindell
 * ------------
 * Assignment 7
 * ------------
 * This header file exports all of the command functions to the main module.
 */

/* I n i t i a l i z a t i o n   f u n c t i o n s */
/*
 * Function: InitPlane
 * Usage: InitPlane(SeatingArray, NameArray, PassengerArray, StandbyNameArray, 
 *    StandbyPartySize);
 * ------------
 * This function initializes all the sub-records in the main record to null values,
 * and also defines where the window, aisle, and middle seats are depending on the width 
 * of the plane (NUM_SEATS) defined in Main.h.
 */
void InitPlane(PlaneType *PlanePtr);

/* P r o c e d u r a l   f u n c t i o n s */
/*
 * Function: ProcessReservationLine
 * Usage: ProcessReservationLine(input, new, PlanePtr);
 * ------------
 * Parses a text string using the scanner module. The input line should consist of 
 * a name, the number in the party, and optionally a seat preference of w, a, or m. 
 * If the input is in the expected format, attempts to place the party on the 
 * plane using the scanned data.
 */
void ProcessReservationLine(string input, ReservationType Reservation, PlaneType *PlanePtr);

/*
 * Function: PlacePartyOnPlane
 * Usage: PlacePartyOnPlane(Name, NumInParty, SeatPreference, Reservation, PlanePtr);
 * ------------
 * Attempts to place the party on the plane, or asks if the user wants to break up the
 * party, place them on standby, or cancel the reservation.
 * Must be passed the name, number in party, seat preference (an enumerated type), 
 * reservation type (also an enumerated type -- new or batch), and the pointer to
 * the plane record.
 */
void PlacePartyOnPlane(string Name, int NumInParty, SeatType SeatPreference, 
	ReservationType Reservation, PlaneType *PlanePtr);
	
/*
 * Function: PrintPassengerRecord
 * Usage: PrintPassengerRecord(ID, existing, PlanePtr);
 * ------------
 * Prints out all of the data for a passenger booked on the plane. 
 * Must be passed the Passenger's ID (acquired with GetPassengerID(Name), 
 * the Reservation type, and a pointer to the plane.
 * If Reservation is new or existing, prints out a multi-line display.
 * If Reservation is batch, prints out a single line display.
 */
void PrintPassengerRecord(int ID, ReservationType Reservation, PlaneType *PlanePtr);

/*
 * Function: PrintStandbyRecord
 * Usage: PrintStandbyRecord(ID, Reservation, PlanePtr);
 * ------------
 * Like PrintPassengerRecord, but for standbys.
 */
void PrintStandbyRecord(int ID, ReservationType Reservation, PlaneType *PlanePtr);

/*
 * Function: ProcessCancellationLine
 * Usage: ProcessCancellationLine(input, PlanePtr);
 * ------------
 * Takes a line of input, parses it with the scanner module.
 * If the person is found on the standby list, the fuction calls 
 * TakePartyOffStandby(), which is used elsewhere. Otherwise, it tries to remove 
 * all instances of the person's name from the passenger list. If a party was 
 * broken up an seated separately, this function deals with that.
 */
void ProcessCancellationLine(string input, PlaneType *PlanePtr);

/*
 * Function: OpenUserFile
 * Usage: OpenUserFile();
 * ------------
 * Upens a file from the disk, and returns a pointer to that file.
 */
FILE *OpenUserFile(void);

/* M i s c e l l a n e o u s   l i t t l e   f u n c t i o n s */
/*
 * Functions: GetPassengerID, GetStandbyID
 * Usage: GetPassengerID(Name, PlanePtr);
 * ------------
 * Searches the plane database for a party record whose name matches the string
 * passed to the function, and returns the party's ID.
 */
int GetPassengerID(string Name, PlaneType *PlanePtr);
int GetStandbyID(string Name, PlaneType *PlanePtr);

/*
 * Function: GetNumFreeSeats
 * Usage: GetNumFreeSeats(PlanePtr);
 * ------------
 * Returns the number of free seats on the plane.
 */
int GetNumFreeSeats(PlaneType *PlanePtr);
