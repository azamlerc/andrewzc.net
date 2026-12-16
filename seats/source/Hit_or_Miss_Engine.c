/*
 * File: Hit_or_Miss_Engine.c
 * ------------
 * Andrew Carhart
 * Computer Science 106A
 * Professor: Robert Plummer
 * Section leader: Alan Frindell
 * ------------
 * Assignment 7
 * ------------
 * This module contains the engine that performs all the modifications to the plane
 * record. 
 */

#include "stdio.h"
#include "genlib.h"
#include "simpio.h"
#include "ctype.h"
#include "strlib.h"
#include "scanner.h"

#include "Hit_or_Miss_Main.h"
#include "Hit_or_Miss_Engine.h"

/* I n i t i a l i z a t i o n   f u n c t i o n s */
void DefineRow(PlaneType *PlanePtr);

/* P r o c e d u r a l   f u n c t i o n s */
bool FindSeatsOnPlane(int NumInParty, SeatType SeatPreference, int *rowPtr, int *seatPtr, 
	PlaneType *PlanePtr);
int BookSeats(string Name, int row, int seat, int NumInParty, SeatType SeatPreference, 
	PlaneType *PlanePtr);
int PlaceOnStandby(string Name, int NumInParty, SeatType SeatPreference, PlaneType *PlanePtr);
void TakePartyOffStandby(int ID, PlaneType *PlanePtr);
void PlaceStandbysOnPlane(PlaneType *PlanePtr);

/* M i s c e l l a n e o u s   l i t t l e   f u n c t i o n s */
int GetNewPassengerID(PlaneType *PlanePtr);
int GetNewStandbyID(PlaneType *PlanePtr);
int GetLargestFreeBlock(int NumToSeat, int *rowPtr, int *seatPtr, PlaneType *PlanePtr);

/* I n i t i a l i z a t i o n   f u n c t i o n s */
/*
 * Function: InitPlane
 * Usage: InitPlane(SeatingArray, NameArray, PassengerArray, StandbyNameArray, StandbyPartySize);
 * ------------
 * This function initializes all the sub-records in the main record to null values,
 * and also defines where the window, aisle, and middle seats are depending on the width 
 * of the plane (NUM_SEATS) defined in Main.h.
 */
void InitPlane(PlaneType *PlanePtr)
{
	int i;
	
	for (i = 0; i < TOTAL_SEATS; i++)
	{	
		PlanePtr->SeatingArray[i / NUM_SEATS][i % NUM_SEATS] = -1;
		PlanePtr->Passenger[i].Name = "";
		PlanePtr->Passenger[i].Row = -1;
		PlanePtr->Passenger[i].Seat = -1;
		PlanePtr->Passenger[i].NumInParty = 0;
		PlanePtr->Passenger[i].SeatPreference = whatever;
	}

	for (i = 0; i < NUM_STANDBYS; i++)
	{	
		PlanePtr->Standby[i].Name = "";
		PlanePtr->Standby[i].NumInParty = 0;
		PlanePtr->Standby[i].SeatPreference = whatever;
	}
	
	DefineRow(PlanePtr);
}

/*
 * Function: DefineRow
 * Usage: DefineRow(SeatTypeArray);
 * ------------
 * This function tells the program where the window and aisle seats are.
 * First, it assumes that the first and last seats in the row are window seats.
 * Then, it makes all the other seats middle seats.
 * Last, it makes certain seats aisle seats depending on the size of the plane.
 */
void DefineRow(PlaneType *PlanePtr)
{
	int i;
	
	PlanePtr->RowDef[0] = window;
	for (i = 1; i < NUM_SEATS - 1; i++)
	{
		PlanePtr->RowDef[i] = middle;
	}
	PlanePtr->RowDef[NUM_SEATS - 1] = window;
	
	switch (NUM_SEATS)
	{
	  	case 1:
  		case 2:
		case 3:
			break;
	  	case 4:
	  	case 5:
			PlanePtr->RowDef[1] = aisle;
			PlanePtr->RowDef[2] = aisle;
			break;
		case 6:	
			PlanePtr->RowDef[2] = aisle;
			PlanePtr->RowDef[3] = aisle;
			break;
	  	case 7:
	  	case 8:
	  	case 9:
			PlanePtr->RowDef[1] = aisle;
			PlanePtr->RowDef[2] = aisle;
			PlanePtr->RowDef[NUM_SEATS - 3] = aisle;
			PlanePtr->RowDef[NUM_SEATS - 2] = aisle;
			break;
	  	case 10:
	  	case 11:
	  	case 12:
			PlanePtr->RowDef[2] = aisle;
			PlanePtr->RowDef[3] = aisle;
			PlanePtr->RowDef[NUM_SEATS - 4] = aisle;
			PlanePtr->RowDef[NUM_SEATS - 3] = aisle;
			break;
	  	case 13:
	  	case 14:
	  	case 15:
			PlanePtr->RowDef[3] = aisle;
			PlanePtr->RowDef[4] = aisle;
			PlanePtr->RowDef[NUM_SEATS - 5] = aisle;
			PlanePtr->RowDef[NUM_SEATS - 4] = aisle;
			break;
		default:
			printf("Error: they don't make planes that wide.\n");
	}
}

/* P r o c e d u r a l   f u n c t i o n s */
/*
 * Function: ProcessReservationLine
 * Usage: ProcessReservationLine(input, new, PlanePtr);
 * ------------
 * Parses a text string using the scanner module. The input line should consist of a name, 
 * the number in the party, and optionally a seat preference of w, a, or m. 
 * If the input is in the expected format, attempts to place the party on the 
 * plane using the scanned data.
 */
void ProcessReservationLine(string input, ReservationType Reservation, PlaneType *PlanePtr)
{
	string Name;
	int NumInParty;
	SeatType SeatPreference;
	
	InitScanner(input);
	IgnoreSpaces(TRUE);
	if (AtEndOfLine())
	  {
		printf("Bad input: missing name and number in party.\n");
	  }
	 else
	  {
		Name = GetNextToken();
		if (AtEndOfLine())	
		/* if the string is empty... */
		  {
			printf("Bad input: missing number in party.\n");
		  }
		 else
		  {	
			if ((GetPassengerID(Name, PlanePtr) != -1) || (GetStandbyID(Name, PlanePtr) != -1))
			/* if the name is already on the passenger or standby lists... */
			  {
				switch (Reservation)
				{
					case batch:
					    printf("Error: name already in use.\n");
					    break;
					case new:
					    printf("\nSorry, someone with that name has already made reservations.\n");
					    printf("Please use a unique name.\n");
					    break;
				}
			  }
			 else
			  {
				NumInParty = StringToInteger(GetNextToken());
				if (AtEndOfLine())
				/* if no seat preference is given, assume "whatever" */
				  {
					PlacePartyOnPlane(Name, NumInParty, whatever, Reservation, PlanePtr);
				  }
				 else
				 /* if a seat preference is given */
				  {
					SeatPreference = CharToSeatType(IthChar(GetNextToken(), 0));
					if (AtEndOfLine())	
					  {
						PlacePartyOnPlane(Name, NumInParty, SeatPreference, Reservation, PlanePtr);
					  }
					 else
					 /* if more than three tokens */
					  {
					  	printf("Bad input: Too much information.\n");
					  }
				  }
			  }
	  	  }
	  }
}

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
	ReservationType Reservation, PlaneType *PlanePtr)
{
	int row, seat, ID;
	bool foundSeats;
	char command;
	int NumToSeat, LargestFreeBlock, blockCount, *IDarray;
	
	IDarray = GetBlock(NumInParty * sizeof(int));
	
	foundSeats = FindSeatsOnPlane(NumInParty, SeatPreference, &row, &seat, PlanePtr);
	if (foundSeats)
	/* if there is a solid block of seats on the plane, book the seats */
	  {
	 	ID = BookSeats(Name, row, seat, NumInParty, SeatPreference, PlanePtr);
	 	PrintPassengerRecord(ID, Reservation, PlanePtr); 
	  }
	 else 
	  {
		if (GetNumFreeSeats(PlanePtr) >= NumInParty)
		/* if there is enough space on the plane, but so contiguous seats... */ 
		  {
			if (Reservation == batch)
			/* don't prompt the user if he is reading a file, just place the party on standby if possible... */ 
			  {
			    command = 's';
			  }
			 else
			  {
			   	printf("\nThere are no unoccupied blocks of seats that large. You may:\n");
			 	printf("   B) Break up the party into smaller parties\n");
			 	printf("   S) Place the party on standby\n");
			 	printf("   C) Cancel reservation\n\n");
			 	command = GetCommand();
			 	printf("\n");
			  }
		 	switch (command)
		 	{
		 		case 'b':
		 			NumToSeat = NumInParty;
		 			blockCount = 0;
		 			while (NumToSeat > 0)
		 			{
		 				LargestFreeBlock = GetLargestFreeBlock(NumToSeat, &row, &seat, PlanePtr);
		 				IDarray[blockCount] = BookSeats(Name, row, seat, LargestFreeBlock, SeatPreference, PlanePtr);
		 				PrintPassengerRecord(IDarray[blockCount], batch, PlanePtr);
		 				blockCount++;
		 				NumToSeat -= LargestFreeBlock;
		 			}
		 			printf("Party broken up into %d blocks.\n", blockCount);
		 			break;
		 		case 's':
		 			ID = PlaceOnStandby(Name, NumInParty, SeatPreference, PlanePtr);
					PrintStandbyRecord(ID, Reservation, PlanePtr);
		 			break;
		 		case 'c':
		 			printf("Reservation request cancelled.\n");
		 			break;
		 	}
		  }
		 else
		/* if there is not enough space on the plane... */ 
		  {
			if (Reservation == batch)
			  {
			    command = 's';
			  }
			 else
			  {
			 	printf("\nThere are not enough available seats for that party. You may:\n");
			 	printf("   S) Place the party on standby\n");
			 	printf("   C) Cancel reservation\n\n");
			 	command = GetCommand();
			 	printf("\n");
			  }
		 	switch (command)
		 	{
		 		case 's':
		 			ID = PlaceOnStandby(Name, NumInParty, SeatPreference, PlanePtr);
					PrintStandbyRecord(ID, Reservation, PlanePtr);
		 			break;
		 		case 'c':
		 			printf("Reservation request cancelled.\n");
		 			break;
		 	}
		  }
	  }
}

/*
 * Function: FindSeatsOnPlane
 * Usage: FindSeatsOnPlane(NumInParty, SeatPreference, &row, &seat, PlanePtr);
 * ------------
 * One of the most complex functions in the program. Contains a while loop that searches through the plane.
 * If it finds an acceptable block of seats, it uses pointers to return both the row and seat number of
 * the first seat in the block, and then terminates the while loop. If the single-person party includes a seat 
 * preference, the loop looks for both preferred and unpreferred seats. If it finds an unpreferred seat, it 
 * return its location but keeps looking for a preferred seat. If it finds a preferred seat, it returns *that*
 * and terminates. 
 */
bool FindSeatsOnPlane(int NumInParty, SeatType SeatPreference, int *rowPtr, int *seatPtr, 
	PlaneType *PlanePtr)
{
	int counter, row, seat;
	bool FoundSeat, FoundPreferredSeat, FoundUnpreferredSeat;
	
	row = 0;
	seat = 0;
	FoundSeat = FALSE;
	FoundPreferredSeat = FALSE;
	FoundUnpreferredSeat = FALSE;
	
	while (!FoundSeat && !FoundPreferredSeat)
	{
	  	if (seat >= NUM_SEATS)
	  	/* if at the end of a row, move to the beginning of the next row. */
	  	  {
	  	    seat = 0;
	  	    row++;
	  	  }
	  	 else 
	  	  {
		  	if (row == NUM_ROWS)
	  	/* if at the back of the plane, terminate the while loop. */
		  	  {
		  	    if (FoundUnpreferredSeat)
	  			/* if the function found an unpreferred seat but did not terminate... */
			  	  {	
			        return TRUE;
			  	  }
			  	 else 
			  	  {
			  	    return FALSE;
			  	  }
		  	  }
			counter = 0;
			while (PlanePtr->SeatingArray[row][seat] == -1)
	  		/* keep looping while looking at empty seats... */
			{
				counter++;
				if (counter == NumInParty)
	  			/* if the program located a block of the right size */
				  {
					if (NumInParty == 1)
					  {
						if (PlanePtr->RowDef[seat] == SeatPreference)
	  					/* if the seat is of the preferred type... */
						  {
				  			*rowPtr = row;
			  				*seatPtr = seat;
							FoundPreferredSeat = TRUE;
					  		break;
					  	  }
						 else
						  {
					  		if (!FoundUnpreferredSeat)
					  		  {
					  		  	*rowPtr = row;
			  					*seatPtr = seat;
							  }
					  		FoundUnpreferredSeat = TRUE;
					  		seat++;
						    if (seat >= NUM_SEATS)
	  						/* if this weren't here, the last seat on one row and the first on the next 
	  						   would be considered contiguous. */
						  	  {
						  	    break;
						  	  }
					  		counter = 0;
						  }
					  }
					 else
	  				/* if the party is larger than one, and we just found a block of the right size */
					  {
				  		*rowPtr = row;
				  		*seatPtr = seat - NumInParty +1; /* that is, the first seat in the block! */
				  		FoundSeat = TRUE;
				  		break;
					  }
				  }
				 else
	  			/* otherwise, go on to the next seat */
				  {
				    seat++;
				    if (seat >= NUM_SEATS)
				  	  {
				  	    break;
				  	  }
				  }
			}		
			if (FoundSeat || FoundPreferredSeat)
			  {
			    return TRUE;
			  }
			 else
			  {
			  	seat++;
			  }
		  }
	}
}

/*
 * Function: BookSeats
 * Usage: BookSeats(Name, row, seat, NumInParty, SeatPreference, PlanePtr);
 * ------------
 * Takes seating information for one passenger and modifies most of the arrays with updated information.
 */
int BookSeats(string Name, int row, int seat, int NumInParty, SeatType SeatPreference, 
	PlaneType *PlanePtr)
{
	int ID, i;
	
	ID = GetNewPassengerID(PlanePtr);
	PlanePtr->Passenger[ID].Name = Name;
	for (i = 0; i < NumInParty; i++)
	{
		PlanePtr->SeatingArray[row][seat + i] = ID;
	}
	PlanePtr->Passenger[ID].Row = row;
	PlanePtr->Passenger[ID].Seat = seat;
	PlanePtr->Passenger[ID].NumInParty = NumInParty;
	PlanePtr->Passenger[ID].SeatPreference = SeatPreference;	
	
	return ID;
}

/*
 * Function: PlaceOnStandby
 * Usage: PlaceOnStandby(Name, NumInParty, SeatPreference, PlanePtr);
 * ------------
 * Takes seating information for one passenger and modifies most of the 
 * arrays with updated information.
 */
int PlaceOnStandby(string Name, int NumInParty, SeatType SeatPreference, 
	PlaneType *PlanePtr)
{
	int ID;
	
	ID = GetNewStandbyID(PlanePtr);
	if (ID != -1)
	  {
	  	PlanePtr->Standby[ID].Name = Name;
	  	PlanePtr->Standby[ID].NumInParty = NumInParty;
	  	PlanePtr->Standby[ID].SeatPreference = SeatPreference;
	  }
	 return ID;
}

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
void PrintPassengerRecord(int ID, ReservationType Reservation, PlaneType *PlanePtr)
{
	switch (Reservation)
	{
		case new:
			printf("\nReservation made for party #%d:\n\n", ID + 1);
			break;
		case existing:
			printf("\nPassenger record for party #%d:\n\n", ID + 1);
			break;
		case batch:
			printf("Reservation made for %s, party of %d, row %d, seat", 
				PlanePtr->Passenger[ID].Name, PlanePtr->Passenger[ID].NumInParty,
				PlanePtr->Passenger[ID].Row + 1);
			if (PlanePtr->Passenger[ID].NumInParty == 1)
			  {
			    printf(" %c.\n", SeatNumberToLetter(PlanePtr->Passenger[ID].Seat));
			  }
			 else
			  {
			  	printf("s %c-%c.\n", SeatNumberToLetter(PlanePtr->Passenger[ID].Seat), 
			  		SeatNumberToLetter(PlanePtr->Passenger[ID].Seat + PlanePtr->Passenger[ID].NumInParty - 1));
			  }
			break;
	}
	if (Reservation != batch)
	{
		printf("   Name: ");
		printf(PlanePtr->Passenger[ID].Name);
		printf("\n   Number in party: %d\n", PlanePtr->Passenger[ID].NumInParty);
		printf("   Seat preference: ");
		printf(SeatTypeToString(PlanePtr->Passenger[ID].SeatPreference));
		printf("\n   Row: %d\n", PlanePtr->Passenger[ID].Row + 1);
		if (PlanePtr->Passenger[ID].NumInParty == 1)
		  {
		    printf("   Seat: %c\n", SeatNumberToLetter(PlanePtr->Passenger[ID].Seat));
		  }
		 else
		  {
		  	printf("   Seats: %c-%c\n", SeatNumberToLetter(PlanePtr->Passenger[ID].Seat), 
		  		SeatNumberToLetter(PlanePtr->Passenger[ID].Seat + PlanePtr->Passenger[ID].NumInParty - 1));
		  }
	}
}

/*
 * Function: PrintStandbyRecord
 * Usage: PrintStandbyRecord(ID, Reservation, PlanePtr);
 * ------------
 * Like PrintPassengerRecord, but for standbys.
 */
void PrintStandbyRecord(int ID, ReservationType Reservation, PlaneType *PlanePtr)
{
	if (ID == -1)
	  {
		switch (Reservation)
		{
			case new:
			case existing:
				printf("Sorry, there is no more room on the standby list.\n");
				break;
			case batch:
			    printf("Error: no more room on standby list.\n");
				break;
		}
	  }
	 else 
	  {
		switch (Reservation)
		{
			case new:
				printf("Party placed on standby list at position #%d:\n\n", ID + 1);
				break;
			case existing:
				printf("\nInformation for party on standby at position #%d:\n\n", ID + 1);
				break;
			case batch:
			    printf("%s, party of %d, placed on standby at position #%d:\n", 
					PlanePtr->Standby[ID].Name, PlanePtr->Standby[ID].NumInParty, ID + 1);
				break;
		}
		if (Reservation != batch)
		{
			printf("   Name: ");
			printf(PlanePtr->Standby[ID].Name);
			printf("\n   Number in party: %d\n", PlanePtr->Standby[ID].NumInParty);
			printf("   Seat preference: ");
			printf(SeatTypeToString(PlanePtr->Standby[ID].SeatPreference));
			printf("\n");
		}
	  }
}

/*
 * Function: ProcessCancellationLine
 * Usage: ProcessCancellationLine(input, PlanePtr);
 * ------------
 * Takes a line of input, parses it with the scanner module.
 * If the person is found on the standby list, the fuction calls TakePartyOffStandby(),
 * which is used elsewhere. Otherwise, it tries to remove all instances of the person's name from the 
 * passenger list. If a party was broken up an seated separately, this function deals with that.
 */
void ProcessCancellationLine(string input, PlaneType *PlanePtr)
{
	string Name;
	int NumInParty;
	SeatType SeatPreference;
	int ID, counter, i;
	
	InitScanner(input);
	IgnoreSpaces(TRUE);
	if (AtEndOfLine())
	  {
		printf("Bad input: missing name.\n");
	  }
	 else
	  {
		Name = GetNextToken();
		if (AtEndOfLine())	
		  {
			ID = GetStandbyID(Name, PlanePtr);
			if (ID != -1)
			  {
				TakePartyOffStandby(ID, PlanePtr);
				printf("\nStandby reservation for party #%d cancelled.\n", ID + 1);
			  }
			 else
			  {
			  	ID = GetPassengerID(Name, PlanePtr);
				if (ID == -1)
				  {
					printf("Error: no party with that name.\n");
			  	  }
			  	 else
				  {
					counter = 0;
					while (ID != -1)
					{
						for (i = 0; i < PlanePtr->Passenger[ID].NumInParty; i++)
						{
							PlanePtr->SeatingArray[PlanePtr->Passenger[ID].Row][PlanePtr->Passenger[ID].Seat + i] = -1;
						}
						PlanePtr->Passenger[ID].Name = "";
						PlanePtr->Passenger[ID].Row = -1;
						PlanePtr->Passenger[ID].Seat = -1;
						PlanePtr->Passenger[ID].NumInParty = 0;
						PlanePtr->Passenger[ID].SeatPreference = whatever;
						counter++;
						ID = GetPassengerID(Name, PlanePtr);
					}
					printf("\nReservations for %s cancelled.\n", Name);
					PlaceStandbysOnPlane(PlanePtr);
				  }			  		
			  }
		  }
		 else
		  {	
			printf("Bad input: Too much information.\n");
	  	  }
	  }
}

/*
 * Function: TakePartyOffStandby
 * Usage: TakePartyOffStandby(ID, PlanePtr);
 * ------------
 * Starting with the party to be removed, replaces every entry with the next one and
 * initializes the last entry.
 */
void TakePartyOffStandby(int ID, PlaneType *PlanePtr)
{
	int i;
	
	for (i = ID; i < NUM_STANDBYS - 1; i++)
	{
		PlanePtr->Standby[i].Name = PlanePtr->Standby[i + 1].Name;
		PlanePtr->Standby[i].NumInParty =  PlanePtr->Standby[i + 1].NumInParty;
		PlanePtr->Standby[i].SeatPreference =  PlanePtr->Standby[i + 1].SeatPreference;
	} 		
	PlanePtr->Standby[NUM_STANDBYS - 1].Name = "";
	PlanePtr->Standby[NUM_STANDBYS - 1].NumInParty = 0;
	PlanePtr->Standby[NUM_STANDBYS - 1].SeatPreference = whatever;
}

/*
 * Function: PlaceStandbysOnPlane
 * Usage: PlaceStandbysOnPlane(PlanePtr);
 * ------------
 * Looks through the standby list in order and tries to place each party on the plane. The 
 * function keeps track of all the *names* of people who then have to be taken off of the
 * standby list, since the ID numbers are shuffled around whenever someone is taken off.
 */
void PlaceStandbysOnPlane(PlaneType *PlanePtr)
{
	int row, seat, ID, i;
	bool foundSeats;
	string PartiesToRemove[NUM_STANDBYS]; /* An array of the names of parties to be removed. */
	int NumPartiesToRemove;               /* The number of values stored in that array. */
	 
	NumPartiesToRemove = 0;
	for (i = 0; i < NUM_STANDBYS; i++)
	{
		foundSeats = FindSeatsOnPlane(PlanePtr->Standby[i].NumInParty, 
			PlanePtr->Standby[i].SeatPreference, &row, &seat, PlanePtr);
		if (foundSeats)
		  {
		 	ID = BookSeats(PlanePtr->Standby[i].Name, row, seat, PlanePtr->Standby[i].NumInParty, 
		 		PlanePtr->Standby[i].SeatPreference, PlanePtr);
		 	PrintPassengerRecord(ID, batch, PlanePtr);
		 	PartiesToRemove[NumPartiesToRemove] = PlanePtr->Standby[i].Name;
		 	NumPartiesToRemove++;
		  }
	}
	for (i = 0; i < NumPartiesToRemove; i++)
	{
		TakePartyOffStandby(GetStandbyID(PartiesToRemove[i], PlanePtr), PlanePtr);
	}
}

/*
 * Function: OpenUserFile
 * Usage: OpenUserFile();
 * ------------
 * Upens a file from the disk, and returns a pointer to that file.
 */
FILE *OpenUserFile(void)
{
	string filename;
	FILE *result;
	
	while (TRUE)
	{
		printf("Please enter the name of the reservation file you want to use: > ");
		filename = GetLine();
		result = fopen(filename, "r");
		if (result != NULL) break;
		printf("Sorry, can't open the file \"%s\".\n", filename);
	}
	printf("\n");
	return result;
}

/* M i s c e l l a n e o u s   l i t t l e   f u n c t i o n s */
/*
 * Function: GetNewPassengerID
 * Usage: GetNewPassengerID(PlanePtr);
 * ------------
 * Returns the lowest positive unused passenger ID, or -1 if there is no room on the passenger list.
 */
int GetNewPassengerID(PlaneType *PlanePtr)
{
	int i;
	for (i = 0; i < TOTAL_SEATS; i++)
	{	
		if (StringEqual(PlanePtr->Passenger[i].Name, ""))
		{
			return(i);
		}
	}
	return(-1);
} 

/*
 * Function: GetPassengerID
 * Usage: GetPassengerID(Name, PlanePtr);
 * ------------
 * Takes a name and returns the party's passenger ID, or -1 if they aren't on the passenger list.
 */
int GetPassengerID(string Name, PlaneType *PlanePtr)
{
	int i;
	for (i = 0; i < TOTAL_SEATS; i++)
	{	
		if (StringEqual(PlanePtr->Passenger[i].Name, Name))
		{
			return(i);
		}
	}
	return(-1);
}

/*
 * Function: GetNewStandbyID
 * Usage: GetNewStandbyID(PlanePtr);
 * ------------
 * Returns the lowest positive unused standby ID, or -1 if there is no room on the standby list.
 */
int GetNewStandbyID(PlaneType *PlanePtr)
{
	int i;
	for (i = 0; i < NUM_STANDBYS; i++)
	{	
		if (StringEqual(PlanePtr->Standby[i].Name, ""))
		{
			return(i);
		}
	}
	return(-1);
} 

/*
 * Function: GetStandbyID
 * Usage: GetStandbyID(Name, PlanePtr);
 * ------------
 * Takes a name and returns the party's standby ID, or -1 if they aren't on the standby list.
 */
int GetStandbyID(string Name, PlaneType *PlanePtr)
{
	int i;
	for (i = 0; i < NUM_STANDBYS; i++)
	{	
		if (StringEqual(PlanePtr->Standby[i].Name, Name))
		{
			return(i);
		}
	}
	return(-1);
}

/*
 * Function: GetNumFreeSeats
 * Usage: GetNumFreeSeats(PlanePtr);
 * ------------
 * Returns the number of free seats on the plane.
 */
int GetNumFreeSeats(PlaneType *PlanePtr)
{
	int row, seat, counter;
	
	counter = 0;
	
	for (row = 0; row < NUM_ROWS; row++)
	{
		for (seat = 0; seat < NUM_SEATS; seat++)
		{
			if (PlanePtr->SeatingArray[row][seat] == -1)
			{
				counter++;
			}
		}
	}
	return(counter);
}

/*
 * Function: GetNumFreeSeats
 * Usage: GetNumFreeSeats(PlanePtr);
 * ------------
 * Returns the size of the largest block of seats on the plane, or NumToSeat if 
 * LargestFreeBlock > NumToSeat. Uses pointers to return the row and seat for the 
 * first seat in that block.
 */
int GetLargestFreeBlock(int NumToSeat, int *rowPtr, int *seatPtr, PlaneType *PlanePtr)
{
	int row, seat, blockRow, blockFirstSeat, counter, LargestFreeBlock;
	
	counter = 0;
	LargestFreeBlock = 0;
	
	for (row = 0; row < NUM_ROWS; row++)
	{
		for (seat = 0; seat < NUM_SEATS; seat++)
		{
			if ((PlanePtr->SeatingArray[row][seat] == -1) && !(counter == NUM_SEATS))
			  {
				if (counter == 0)
				/* if this is the beginning of a new block of free seats */
				  {
					blockRow = row;
					blockFirstSeat = seat;
				  }
				counter++;
			  }
			 else
			  {
			  	if (LargestFreeBlock < counter)
			  	  {
			  		LargestFreeBlock = counter;
			  		*rowPtr = blockRow;
			  		*seatPtr = blockFirstSeat;
			  	  }
			  	counter = 0;
			  }
		}
	}
  	if (LargestFreeBlock < counter)
  	/* This if statement is necessary if the largest free block includes the last seat on the plane */
  	  {
  		LargestFreeBlock = counter;
		*rowPtr = blockRow;
		*seatPtr = blockFirstSeat;
  	  }
  	if (LargestFreeBlock > NumToSeat)
   	  {
  		return(NumToSeat);
  	  }
  	 else
  	  {
  		return(LargestFreeBlock);
  	  }
}