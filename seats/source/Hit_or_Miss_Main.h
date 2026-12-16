/*
 * File: Hit_or_Miss_Main.h
 * ------------
 * Andrew Carhart
 * Computer Science 106A
 * Professor: Robert Plummer
 * Section leader: Alan Frindell
 * ------------
 * Assignment 7
 * ------------
 * This file includes the constants of the plane and the various enumerations.
 */

/* P l a n e   s i z e   c o n s t a n t s */
#define NUM_ROWS 12           /* Must be greater than 0 */
#define NUM_SEATS 6          /* Must be between 1 and 15 */
#define TOTAL_SEATS (NUM_ROWS * NUM_SEATS)
#define NUM_STANDBYS 20

/* M i s c e l l a n e o u s   c o n s t a n t s */
/* Whenver the program asks you to choose from a menu, it prompts the 
   user with this string. Used for internal testing: "What is your command, sire? > ") */
#define COMMAND_PROMPT "What is your command? > "

/* E n u m e r a t i o n s */
/* Every seat on the plane has a SeatType, and the user can request a seat of a 
   certain type as well. */
typedef enum {window, middle, aisle, whatever} SeatType;
/* When printing out a record, determines how the record is displayed. */
typedef enum {new, existing, batch} ReservationType;

/* R e c o r d s */
typedef struct
{
	string Name;
	int Row;
	int Seat;
	int NumInParty;
	SeatType SeatPreference;
} PassengerType;

typedef struct
{
	string Name;
	int NumInParty;
	SeatType SeatPreference;
} StandbyType;

typedef struct
{
	int SeatingArray[NUM_ROWS][NUM_SEATS];  /* This is the seating grid and 
											   holds party numbers. */
	SeatType RowDef[NUM_SEATS];			    /* This keeps track of where the 
											   windows and aisles of the plane are. */
	PassengerType Passenger[TOTAL_SEATS];   /* Each passenger's data is stored here. */
	StandbyType Standby[NUM_STANDBYS];		/* Each standby's data is stored here. */
} PlaneType;

/* M e n u   f u n c t i o n s */
/* This function prompts the user for input and returns a single character.  */
char GetCommand(void);

/* T y p e   C o n v e r s i o n   F u n c t i o n s */
/* These three functions turn one kind of data into another...
   their names are totally self explanatory.  */
SeatType CharToSeatType(char c);
string SeatTypeToString(SeatType seat);
char SeatNumberToLetter(int seat);

