document.addEventListener("DOMContentLoaded", function() {
  const givenNumbersEl = document.getElementById('givenNumbers');
  const targetNumberEl = document.getElementById('targetNumber');
  const generateButton = document.getElementById('generate');
  let largeNumbersCount = 0; // New variable to replace largeNumbersEl

  // New Event Listener Block
const largeNumberButtons = document.querySelectorAll('.largeNumberButton');

largeNumberButtons.forEach(button => {
  button.addEventListener('click', function(e) {
    // Remove 'selected' class from all buttons
    largeNumberButtons.forEach(btn => {
      btn.classList.remove('selected');
      btn.setAttribute('aria-pressed', 'false');
    });

    // Add 'selected' class to clicked button
    e.target.classList.add('selected');
    e.target.setAttribute('aria-pressed', 'true');

    // Update the number of large numbers
    largeNumbersCount = parseInt(e.target.getAttribute('data-value'));
  });
});


  let givenNumbers = [];
  let targetNumber = 0;

  generateButton.addEventListener('click', function() {
    givenNumbers = generateGivenNumbers(largeNumbersCount); // Using the new variable here
    targetNumber = generateTargetNumber();

    givenNumbersEl.innerHTML = 'Given Numbers: ' + givenNumbers.join(', ');
    targetNumberEl.innerHTML = 'Target Number: ' + targetNumber;
  });
});

function generateGivenNumbers(largeNumbersCount) {
  const smallNumbers = Array.from({length: 10}, (_, i) => i + 1);
  const largeNumbers = [25, 50, 75, 100];
  const selectedLargeNumbers = [];
  const selectedSmallNumbers = [];

  for (let i = 0; i < largeNumbersCount; i++) {
    const index = Math.floor(Math.random() * largeNumbers.length);
    selectedLargeNumbers.push(largeNumbers.splice(index, 1)[0]);
  }

  for (let i = 0; i < 6 - largeNumbersCount; i++) {
    const index = Math.floor(Math.random() * smallNumbers.length);
    selectedSmallNumbers.push(smallNumbers.splice(index, 1)[0]);
  }

  return selectedLargeNumbers.concat(selectedSmallNumbers);
}

function generateTargetNumber() {
  return Math.floor(Math.random() * 899) + 100;
}
