/*
 * File: Hit_or_Miss_Main.c
 * ------------
 * Andrew Carhart
 * Computer Science 106A
 * Professor: Robert Plummer
 * Section leader: Alan Frindell
 * ------------
 * Assignment 7
 * ------------
 * This program simulates an airline reservation computer. The main reason that airlines
 * have problems with their computer systems is that most of them use PCs instead of Macs.
 *
 * Look, ma, no global variables! The database is contained in a single record with two sub-records,  
 * and the functions just pass around a pointer to the main record. Thus, any function can get at 
 * any of the data all of the time, as long as it is passed PlanePtr. 
 *
 * You can make the plane any size you want, within reason, by adjusting the constants in
 * the Hit_or_Miss_Main.h header file. The program is smart enough to place the aisles in the 
 * right places if you change the widthe of the plane.
 *
 * Main handles all the menus and such, while the Engine.c module does all the scheduling 
 * work. Main contains functions that process each command from the main menu, and each
 * of those functions calls procedural functions from the Engine.c module.
 */

#include "stdio.h"
#include "genlib.h"
#include "simpio.h"
#include "ctype.h"
#include "strlib.h"
#include "scanner.h"

#include "Hit_or_Miss_Main.h"
#include "Hit_or_Miss_Engine.h"

/* M e n u   f u n c t i o n s */
void PrintMenu(void);
void ExecuteCommand(char command, PlaneType *PlanePtr);

/* C o m m a n d   f u n c t i o n s */
void ReserveSeats(PlaneType *PlanePtr);
void CancelReservation(PlaneType *PlanePtr);
void PrintSeatingChart(PlaneType *PlanePtr);
void PrintPassengerList(PlaneType *PlanePtr);
void CheckPassengerRecord(PlaneType *PlanePtr);
void CheckAvailability(PlaneType *PlanePtr);
void ShowStandbys(PlaneType *PlanePtr);
void ReadFile(PlaneType *PlanePtr);

/*
 * Function: main
 * ------------
 * Contains a loop that prints the main menu, gets a command, and then executes it. 
 */
void main(void)
{
	/* Primary array record */
	PlaneType Plane;
		
	/* Variables used only in main */
	char command;
	
	/* Initialization functions */
	InitPlane(&Plane); 
	
	printf("Welcome to Hit or Miss Airlines' Reservation Processing System.\n");
	printf("Version 2.1 by Andrew Carhart.\n"); 
	/* No one will buy anything that is labeled "1.0", that makes it seem untested. */
	
	while (TRUE)
	{
		PrintMenu();
		command = GetCommand();
		if (command == 'q') break;
		ExecuteCommand(command, &Plane);
	}
}

/* M e n u   f u n c t i o n s */
/*
 * Function: PrintMenu
 * Usage: PrintMenu();
 * ------------
 * Prints the menu of choices.
 */
void PrintMenu(void)
{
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

/*
 * Function: GetCommand
 * Usage: command = GetCommand();
 * ------------
 * This function prompts the user for a command and returns the result in lower case.
 */
char GetCommand(void)
{
	string input;

	printf(COMMAND_PROMPT);
	input = GetLine();
	return(tolower(IthChar(input, 0)));
}

/*
 * Function: ExecuteCommand
 * Usage: ExecuteCommand(command);
 * ------------
 * Contains a case statement that takes a command and performs the appropriate action.
 */
void ExecuteCommand(char command, PlaneType *PlanePtr)
{
	printf("\n");
	switch (command)
	{
		case 'r': 
			ReserveSeats(PlanePtr);
			break;
		case 'c':
			CancelReservation(PlanePtr);
			break;
		case 'p':
			PrintSeatingChart(PlanePtr);
			break;
		case 'l':
			PrintPassengerList(PlanePtr);
			break;
		case 'e':
			CheckPassengerRecord(PlanePtr);
			break;
		case 'a':
			CheckAvailability(PlanePtr);
			break;
		case 's':
			ShowStandbys(PlanePtr); 
			break;
		case 'f':
			ReadFile(PlanePtr); 
			break;
		default: 
			printf("Sorry, that is not a valid command.\n");
	}
}

/* C o m m a n d   f u n c t i o n s */
/*
 * Function: ReserveSeats
 * Usage: ReserveSeats(PlanePtr);
 * ------------
 * Prompts the user for a name, number, and seat preference and calls a function to 
 * make the reservation.
 */
void ReserveSeats(PlaneType *PlanePtr)
{
	string input;
	
	printf("Making a new reservation:\n\n");
	printf("Please enter the party's name, the number of people in party,\n");
	printf("and (optionally) the seat preference. Use spaces to separate input.\n");
	printf("The seat preference should be w)indow, a)isle, or m)iddle.\n");
	printf(" > ");
	input = GetLine();
	ProcessReservationLine(input, new, PlanePtr);
}

/*
 * Function: CancelReservation
 * Usage: CancelReservation(PlanePtr);
 * ------------
 * Prompts the user for a name and calls a function to cancel that party's reservations.
 */
void CancelReservation(PlaneType *PlanePtr)
{
	string input;
	
	printf("Cancelling a reservation:\n\n");
	printf("Please enter the party's name: > ");
	input = GetLine();
	ProcessCancellationLine(input, PlanePtr);
}

/*
 * Function: PrintSeatingChart
 * Usage: PrintSeatingChart(PlanePtr);
 * ------------
 * Prints a seating grid that shows where each party is seated.
 */
void PrintSeatingChart(PlaneType *PlanePtr)
{
	int row, seat, ID;
	
	printf("Seating Chart for this flight:\n\n    ");
	for (seat = 0; seat < NUM_SEATS; seat++)
	{
		printf("%c          ", SeatNumberToLetter(seat));
	}
	printf("\n    ");
	for (seat = 0; seat < NUM_SEATS; seat++)
	{
		printf("%-10s ", SeatTypeToString(PlanePtr->RowDef[seat]));
	}
	printf("\n    ");
	for (seat = 0; seat < NUM_SEATS; seat++)
	{
		printf("---------- ");
	}
	printf("\n");
	for (row = 0; row < NUM_ROWS; row++)
	{
		printf("%3d ", row + 1);
		for (seat = 0; seat < NUM_SEATS; seat++)
		{
			ID = PlanePtr->SeatingArray[row][seat];
			if (ID == -1)
			  {
			  	printf("——         ");
			  }
			 else
			  {
				printf("%-10s ", PlanePtr->Passenger[ID].Name);  
			  }
		}
		printf("\n");
	}
}

/*
 * Function: PrintPassengerList
 * Usage: PrintPassengerList(PlanePtr);
 * ------------
 * Prints a list of passengers, sorted by the order in which the reservations were made.
 */
void PrintPassengerList(PlaneType *PlanePtr)
{
	int row, seat, ID;
	
	printf("Passenger List for this flight:\n\n");
	printf("Name       Row     Seat    Party   Seat Preference\n");
	printf("----       ----    ----    -----   ---------------\n");
	for (ID = 0; ID < TOTAL_SEATS; ID++)
	{
		if (!StringEqual(PlanePtr->Passenger[ID].Name,""))
		  {
			printf("%-11s", PlanePtr->Passenger[ID].Name);
			printf("%-7d ", PlanePtr->Passenger[ID].Row + 1);
			if (PlanePtr->Passenger[ID].NumInParty == 1)
			  {
			  	printf("%c       ", SeatNumberToLetter(PlanePtr->Passenger[ID].Seat));
			  }
			 else
			  {	
			  	printf("%c-%c     ", SeatNumberToLetter(PlanePtr->Passenger[ID].Seat), 
			  		SeatNumberToLetter(PlanePtr->Passenger[ID].Seat + PlanePtr->Passenger[ID].NumInParty - 1)); 
			  }
			printf("%-7d ", PlanePtr->Passenger[ID].NumInParty);
			printf("%-13s", SeatTypeToString(PlanePtr->Passenger[ID].SeatPreference));
			printf("\n");
		  }
	}
}

/*
 * Function: CheckPassengerRecord
 * Usage: CheckPassengerRecord(5, existing, PlanePtr);
 * ------------
 * Prints out a passenger record. ReservationType is an enumerated type that can be
 * new, existing, or batch. New or existing produce a multi-line readout with a 
 * particular header. Batch produces a terse one-line result.
 */
void CheckPassengerRecord(PlaneType *PlanePtr)
{
	string input;
	int ID;
	
	printf("Checking passenger record:\n\n");
	printf("Please enter the passenger's name: > ");
	input = GetLine();
	ID = GetPassengerID(input, PlanePtr);
	if (ID != -1)
	  {
	  	PrintPassengerRecord(ID, existing, PlanePtr);
	  }
	 else
	  {
		ID = GetStandbyID(input, PlanePtr);
		if (ID != -1)
		  {
		  	PrintStandbyRecord(ID, existing, PlanePtr);
		  }
		 else
		  {
		  	printf("\nSorry, that name was not found.\n");
		  }	
	  }
}

/*
 * Function: CheckAvailability
 * Usage: CheckAvailability(PlanePtr);
 * ------------
 * This short function prints out a number returned by GetNumFreeSeats(). It doesn't do
 * any work because GetNumFreeSeats() is used elsewhere -- this just does the text handling.
 */
void CheckAvailability(PlaneType *PlanePtr)
{
	printf("Checking seat availability:\n\n");
	printf("There are %d available seats.\n", GetNumFreeSeats(PlanePtr));
	
}

/*
 * Function: ShowStandbys
 * Usage: ShowStandbys(PlanePtr);
 * ------------
 * Duh...
 */
void ShowStandbys(PlaneType *PlanePtr)
{
	int i;
	
	printf("Standby List for this flight:\n\n");
	printf("No. Name       Party   Seat Preference\n");
	printf("--- ----       -----   ---------------\n");
	for (i = 0; i < NUM_STANDBYS; i++)
	{
		if (!StringEqual(PlanePtr->Standby[i].Name,""))
		/* If the position on the list contains an entry... */
		  {
			printf("%-4d", i + 1);
			printf("%-11s", PlanePtr->Standby[i].Name);
			printf("%-7d ", PlanePtr->Standby[i].NumInParty);
			printf("%-13s", SeatTypeToString(PlanePtr->Standby[i].SeatPreference));
			printf("\n");
		  }
	}
}

/*
 * Function: ReadFile
 * Usage: ReadFile(PlanePtr);
 * ------------
 * Reads in a file of reservations. Each line in the file should be formatted as if 
 * it were being typed directly into the program. This function only performs the file 
 * opening, scanning, and closing. Every line is interpreted using the same function as
 * ProcessReservationLine(), which is passed "batch" to produce only terse output.
 */
void ReadFile(PlaneType *PlanePtr)
{
	FILE *infile;
	int counter;
	string fileline;
	char c;
	bool AtEndOfFile;
	
	
	counter = 0;
	AtEndOfFile = FALSE;
	printf("Reading in a text file of reservations:\n\n");
	infile = OpenUserFile();
	while (!AtEndOfFile)
	{
		c = getc(infile);
		if (c == EOF)
		  {
			AtEndOfFile = TRUE;
		  }
		 else
		  {
			fileline = Concat(CharToString(c), ReadLine(infile));
			ProcessReservationLine(fileline, batch, PlanePtr);
			counter++;
		  }
	}
	printf("\nProcessed reservations for %d parties from file.\n", counter);
	fclose(infile);
}

/* T y p e   C o n v e r s i o n   F u n c t i o n s */
/*
 * Function: CharToSeatType
 * Usage: CharToSeatType(c);
 * ------------
 * Converts the letters w, a, m, or w to an enumeration of type SeatType.
 */
SeatType CharToSeatType(char c)
{
	switch (tolower(c))
	{
		case 'w':
			return window;
		case 'a':
			return aisle;
		case 'm':
			return middle; /* there are some weird people. */
		default: 
			printf("Error(CharToSeatType): no such seat preference: \"%c\". Assuming no preference.\n", c);
			return whatever;
	}
}

/*
 * Function: SeatTypeToString
 * Usage: SeatTypeToString(seat);
 * ------------
 * Converts a SeatType to a string of the same name.
 */
string SeatTypeToString(SeatType seat)
{
	switch (seat)
	{
		case window:
			return "window";
		case aisle:
			return "aisle";
		case middle:
			return "middle";
		case whatever:
			return "no preference";
		default: 
			printf("Error(SeatTypeToString): bad value stored in seat: \"%d\". Assuming no preference.\n", (int)seat);
			return "error";
	}
}

/*
 * Function: SeatNumberToLetter
 * Usage: SeatNumberToLetter(seat);
 * ------------
 * Returns the letter name for a seat, so 0 -> A, 1 -> B, etc.
 */
char SeatNumberToLetter(int seat)
{
	return((char)((int)'A' + seat));
}